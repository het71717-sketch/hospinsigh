/*
# Taken By: explicit feedback-collector selection

1. Summary
Feedback collection is now attributed to an employee chosen manually in the
tablet form, not automatically to the signed-in account.

2. Changes
- `feedback_responses.taken_by_id` (uuid, nullable, FK -> profiles): stores the
  selected collector's profile id. Nullable so historical rows are preserved.
- `submit_feedback` gains optional `p_taken_by_id`. When provided it must match
  an ACTIVE profile; the response stores both the id and the profile's
  full_name (snapshot, survives later renames). When absent the function keeps
  the previous behaviour (collector = signed-in user) so no existing caller
  breaks; the tablet UI makes the dropdown mandatory.

3. Tables / columns changed
- feedback_responses: ADD COLUMN taken_by_id (additive only, no data touched).
- Fully idempotent.
*/

ALTER TABLE public.feedback_responses ADD COLUMN IF NOT EXISTS taken_by_id uuid REFERENCES public.profiles(id);

CREATE OR REPLACE FUNCTION public.submit_feedback(
  p_session_id text, p_patient_id text, p_patient_name text,
  p_department_id uuid, p_doctor_id uuid, p_visit_category text,
  p_visit_from_date date, p_visit_to_date date, p_language text,
  p_overall_rating integer DEFAULT NULL,
  p_recommendation_score integer DEFAULT NULL,
  p_answers jsonb DEFAULT '[]'::jsonb,
  p_ward_type text DEFAULT NULL,
  p_room_number text DEFAULT NULL,
  p_patient_visit_id uuid DEFAULT NULL,
  p_taken_by_id uuid DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_response_id uuid;
  v_existing_id uuid;
  v_form_id uuid;
  v_form_version_id uuid;
  v_dept_name text;
  v_doc_name text;
  v_doctor_dept uuid;
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_answer jsonb;
  v_question_id uuid;
  v_text_value text;
  v_rating_value integer;
  v_is_na boolean;
  v_answer_values jsonb;
  v_complaint_text text;
  v_ward_type text;
  v_room_number text;
  v_valid_room boolean := false;
  v_staff_name text;
  v_taken_by_id uuid;
  v_taken_by_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_session_id IS NULL OR length(trim(p_session_id)) = 0 OR length(p_session_id) > 120 THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;
  IF p_patient_id IS NULL OR length(trim(p_patient_id)) = 0 THEN
    RAISE EXCEPTION 'Patient ID is required';
  END IF;
  IF p_patient_name IS NULL OR length(trim(p_patient_name)) = 0 THEN
    RAISE EXCEPTION 'Patient name is required';
  END IF;
  IF p_visit_category NOT IN ('OPD', 'INPATIENT') THEN
    RAISE EXCEPTION 'Invalid visit category';
  END IF;
  IF p_language NOT IN ('en', 'hi', 'gu') THEN
    RAISE EXCEPTION 'Invalid language';
  END IF;
  IF p_visit_from_date IS NULL OR p_visit_from_date > v_today THEN
    RAISE EXCEPTION 'Invalid visit date';
  END IF;
  IF p_visit_category = 'INPATIENT' THEN
    IF p_visit_to_date IS NULL OR p_visit_to_date > v_today OR p_visit_from_date > p_visit_to_date THEN
      RAISE EXCEPTION 'Invalid inpatient date range';
    END IF;
  END IF;

  SELECT id INTO v_existing_id FROM feedback_responses WHERE session_id = p_session_id LIMIT 1;
  IF v_existing_id IS NOT NULL THEN RETURN v_existing_id; END IF;

  -- Collector: explicitly selected employee when given (must be an active
  -- profile); otherwise falls back to the signed-in user as before.
  IF p_taken_by_id IS NOT NULL THEN
    SELECT full_name INTO v_taken_by_name FROM profiles WHERE id = p_taken_by_id AND is_active = true;
    IF v_taken_by_name IS NULL THEN RAISE EXCEPTION 'Invalid feedback collector'; END IF;
    v_taken_by_id := p_taken_by_id;
  ELSE
    SELECT full_name INTO v_taken_by_name FROM profiles WHERE id = auth.uid();
    v_taken_by_id := auth.uid();
  END IF;

  v_ward_type := NULLIF(trim(COALESCE(p_ward_type, '')), '');
  v_room_number := NULLIF(trim(COALESCE(p_room_number, '')), '');

  IF p_visit_category = 'INPATIENT' THEN
    -- Any non-empty ward name is accepted (imported visits carry real ward
    -- names). Room checking applies only for the canonical categories.
    IF v_ward_type IS NOT NULL AND v_room_number IS NOT NULL THEN
      IF v_ward_type = 'General Ward' AND v_room_number IN ('201','202','203','204','205','206','207','208','209','210','301','302','303','304','305','306','307','308','309','310') THEN v_valid_room := true;
      ELSIF v_ward_type = 'Twin Sharing' AND v_room_number IN ('211','212','213','214','215','216','311','312','313','314','315','316') THEN v_valid_room := true;
      ELSIF v_ward_type = 'Single Room' AND v_room_number IN ('401','402','403','404','405','501','502','503','504','505') THEN v_valid_room := true;
      ELSIF v_ward_type = 'Deluxe' AND v_room_number IN ('406','407','506','507') THEN v_valid_room := true;
      ELSIF v_ward_type = 'Suite' AND v_room_number IN ('408','409','508','509') THEN v_valid_room := true;
      ELSIF v_ward_type = 'ICU' AND v_room_number IN ('601','602','603','604','605','606','607','608') THEN v_valid_room := true;
      ELSIF v_ward_type = 'Isolation' AND v_room_number IN ('609','610','611') THEN v_valid_room := true;
      ELSE
        -- Free-form imported ward names (e.g. 'Deluxe Ward 5th A') are kept
        -- as-is together with their room number; no rejection.
        v_valid_room := true;
      END IF;
      IF NOT v_valid_room THEN RAISE EXCEPTION 'Room number does not belong to selected ward type'; END IF;
    END IF;
  ELSE
    v_ward_type := NULL;
    v_room_number := NULL;
  END IF;

  IF p_patient_visit_id IS NOT NULL THEN
    PERFORM 1 FROM patient_visits WHERE id = p_patient_visit_id AND is_archived = false;
    IF NOT FOUND THEN RAISE EXCEPTION 'Linked patient visit not found or archived'; END IF;
    IF EXISTS (SELECT 1 FROM feedback_responses WHERE patient_visit_id = p_patient_visit_id) THEN
      RAISE EXCEPTION 'Feedback already submitted for this visit';
    END IF;
  END IF;

  SELECT name INTO v_dept_name FROM departments WHERE id = p_department_id AND is_active = true;
  IF v_dept_name IS NULL THEN RAISE EXCEPTION 'Invalid department'; END IF;

  -- Doctor is optional: imported visits may have no doctor linked.
  IF p_doctor_id IS NOT NULL THEN
    SELECT name, department_id INTO v_doc_name, v_doctor_dept FROM doctors WHERE id = p_doctor_id AND is_active = true;
    IF v_doc_name IS NULL THEN RAISE EXCEPTION 'Invalid doctor'; END IF;
    IF v_doctor_dept IS NOT NULL AND v_doctor_dept <> p_department_id THEN
      RAISE EXCEPTION 'Doctor does not belong to selected department';
    END IF;
  END IF;

  -- Only a published patient-audience form may be used for patient feedback
  SELECT id, active_version_id INTO v_form_id, v_form_version_id
  FROM feedback_forms
  WHERE is_active = true
    AND status = 'published'
    AND audience_type = 'PATIENT'
    AND form_type = CASE WHEN p_visit_category = 'INPATIENT' THEN 'IPD' ELSE 'OPD' END
  ORDER BY sort_order ASC, created_at ASC
  LIMIT 1;
  IF v_form_id IS NULL THEN RAISE EXCEPTION 'No active feedback form'; END IF;

  INSERT INTO feedback_responses (
    form_id, form_version_id, patient_id, patient_name,
    doctor_id, doctor_name_raw, department_id, department_name_raw,
    visit_type, visit_date, visit_category, visit_from_date, visit_to_date,
    currently_admitted, language, overall_rating, recommendation_score,
    has_voice_note, session_id, ward_type, room_number, patient_visit_id,
    submitted_by, taken_by_id, taken_by_name, audience_type
  ) VALUES (
    v_form_id, v_form_version_id, trim(p_patient_id), trim(p_patient_name),
    p_doctor_id, v_doc_name, p_department_id, v_dept_name,
    p_visit_category, p_visit_from_date, p_visit_category, p_visit_from_date,
    CASE WHEN p_visit_category = 'OPD' THEN p_visit_from_date ELSE p_visit_to_date END,
    false, p_language, p_overall_rating, p_recommendation_score,
    false, p_session_id, v_ward_type, v_room_number, p_patient_visit_id,
    auth.uid(), v_taken_by_id, COALESCE(v_taken_by_name, ''), 'PATIENT'
  ) RETURNING id INTO v_response_id;

  FOR v_answer IN SELECT * FROM jsonb_array_elements(p_answers)
  LOOP
    v_question_id := (v_answer ->> 'questionId')::uuid;
    v_text_value := v_answer ->> 'textValue';
    v_rating_value := NULLIF(v_answer ->> 'ratingValue', '')::integer;
    v_is_na := COALESCE((v_answer ->> 'isNa')::boolean, false);
    IF v_text_value = '' THEN v_text_value := NULL; END IF;
    -- Multi-select answers arrive as a JSON array under 'answerValues'
    IF jsonb_typeof(v_answer -> 'answerValues') = 'array'
       AND jsonb_array_length(v_answer -> 'answerValues') > 0 THEN
      v_answer_values := v_answer -> 'answerValues';
    ELSE
      v_answer_values := NULL;
    END IF;

    INSERT INTO feedback_answers (response_id, question_id, question_snapshot, answer_value, answer_values, rating_value, is_na)
    SELECT v_response_id, q.id, to_jsonb(q), v_text_value, v_answer_values, v_rating_value, v_is_na
    FROM feedback_questions q WHERE q.id = v_question_id AND q.form_id = v_form_id;
  END LOOP;

  SELECT a.answer_value INTO v_complaint_text
  FROM feedback_answers a JOIN feedback_questions q ON q.id = a.question_id
  WHERE a.response_id = v_response_id AND q.is_complaint = true AND a.answer_value IS NOT NULL;
  IF v_complaint_text IS NOT NULL AND length(trim(v_complaint_text)) > 0 THEN
    INSERT INTO complaints (response_id, description, status, priority)
    VALUES (v_response_id, v_complaint_text, 'open', 'normal');
  END IF;

  IF p_patient_visit_id IS NOT NULL THEN
    INSERT INTO audit_logs (table_name, record_id, action, changed_by, new_value)
    VALUES ('feedback_responses', v_response_id::text, 'feedback_linked_to_visit', auth.uid(),
    jsonb_build_object('visit_id', p_patient_visit_id));
  END IF;

  RETURN v_response_id;
END;
$function$;