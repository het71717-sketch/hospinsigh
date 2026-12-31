-- 1. SUBMIT_FEEDBACK
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'submit_feedback'
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.submit_feedback(
  p_session_id text,
  p_patient_id text,
  p_patient_name text,
  p_department_id uuid,
  p_doctor_id uuid,
  p_visit_category text,
  p_visit_from_date date,
  p_visit_to_date date,
  p_language text,
  p_overall_rating integer DEFAULT NULL,
  p_recommendation_score integer DEFAULT NULL,
  p_answers jsonb DEFAULT '[]'::jsonb,
  p_ward_type text DEFAULT NULL,
  p_room_number text DEFAULT NULL,
  p_patient_visit_id uuid DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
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
  v_complaint_text text;
  v_ward_type text;
  v_room_number text;
  v_valid_room boolean := false;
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

  v_ward_type := NULLIF(trim(COALESCE(p_ward_type, '')), '');
  v_room_number := NULLIF(trim(COALESCE(p_room_number, '')), '');

  IF p_visit_category = 'INPATIENT' THEN
    IF v_ward_type IS NULL THEN RAISE EXCEPTION 'Ward type is required for inpatient visits'; END IF;
    IF v_room_number IS NULL THEN RAISE EXCEPTION 'Room number is required for inpatient visits'; END IF;
    IF v_ward_type NOT IN ('General Ward','Twin Sharing','Single Room','Deluxe','Suite','ICU','Isolation') THEN
      RAISE EXCEPTION 'Invalid ward type';
    END IF;
    IF v_ward_type = 'General Ward' AND v_room_number IN ('201','202','203','204','205','206','207','208','209','210','301','302','303','304','305','306','307','308','309','310') THEN v_valid_room := true;
    ELSIF v_ward_type = 'Twin Sharing' AND v_room_number IN ('211','212','213','214','215','216','311','312','313','314','315','316') THEN v_valid_room := true;
    ELSIF v_ward_type = 'Single Room' AND v_room_number IN ('401','402','403','404','405','501','502','503','504','505') THEN v_valid_room := true;
    ELSIF v_ward_type = 'Deluxe' AND v_room_number IN ('406','407','506','507') THEN v_valid_room := true;
    ELSIF v_ward_type = 'Suite' AND v_room_number IN ('408','409','508','509') THEN v_valid_room := true;
    ELSIF v_ward_type = 'ICU' AND v_room_number IN ('601','602','603','604','605','606','607','608') THEN v_valid_room := true;
    ELSIF v_ward_type = 'Isolation' AND v_room_number IN ('609','610','611') THEN v_valid_room := true;
    END IF;
    IF NOT v_valid_room THEN RAISE EXCEPTION 'Room number does not belong to selected ward type'; END IF;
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

  SELECT name, department_id INTO v_doc_name, v_doctor_dept FROM doctors WHERE id = p_doctor_id AND is_active = true;
  IF v_doc_name IS NULL THEN RAISE EXCEPTION 'Invalid doctor'; END IF;
  IF v_doctor_dept IS NOT NULL AND v_doctor_dept <> p_department_id THEN
    RAISE EXCEPTION 'Doctor does not belong to selected department';
  END IF;

  SELECT id, active_version_id INTO v_form_id, v_form_version_id FROM feedback_forms WHERE is_active = true LIMIT 1;
  IF v_form_id IS NULL THEN RAISE EXCEPTION 'No active feedback form'; END IF;

  INSERT INTO feedback_responses (
    form_id, form_version_id, patient_id, patient_name,
    doctor_id, doctor_name_raw, department_id, department_name_raw,
    visit_type, visit_date, visit_category, visit_from_date, visit_to_date,
    currently_admitted, language, overall_rating, recommendation_score,
    has_voice_note, session_id, ward_type, room_number, patient_visit_id, submitted_by
  ) VALUES (
    v_form_id, v_form_version_id, trim(p_patient_id), trim(p_patient_name),
    p_doctor_id, v_doc_name, p_department_id, v_dept_name,
    p_visit_category, p_visit_from_date, p_visit_category, p_visit_from_date,
    CASE WHEN p_visit_category = 'OPD' THEN p_visit_from_date ELSE p_visit_to_date END,
    false, p_language, p_overall_rating, p_recommendation_score,
    false, p_session_id, v_ward_type, v_room_number, p_patient_visit_id, auth.uid()
  ) RETURNING id INTO v_response_id;

  FOR v_answer IN SELECT * FROM jsonb_array_elements(p_answers)
  LOOP
    v_question_id := (v_answer ->> 'questionId')::uuid;
    v_text_value := v_answer ->> 'textValue';
    v_rating_value := NULLIF(v_answer ->> 'ratingValue', '')::integer;
    v_is_na := COALESCE((v_answer ->> 'isNa')::boolean, false);
    IF v_text_value = '' THEN v_text_value := NULL; END IF;

    INSERT INTO feedback_answers (response_id, question_id, question_snapshot, answer_value, rating_value, is_na)
    SELECT v_response_id, q.id, to_jsonb(q), v_text_value, v_rating_value, v_is_na
    FROM feedback_questions q WHERE q.id = v_question_id AND q.form_id = v_form_id;
  END LOOP;

  SELECT a.answer_value INTO v_complaint_text
  FROM feedback_answers a JOIN feedback_questions q ON q.id = a.question_id
  WHERE a.response_id = v_response_id AND q.order_index = 11 AND a.answer_value IS NOT NULL;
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
$$;

REVOKE ALL ON FUNCTION public.submit_feedback(text,text,text,uuid,uuid,text,date,date,text,integer,integer,jsonb,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_feedback(text,text,text,uuid,uuid,text,date,date,text,integer,integer,jsonb,text,text,uuid) TO authenticated;

-- 2. UHID-ONLY LOOKUP
CREATE OR REPLACE FUNCTION public.lookup_patient_by_uhid(p_uhid text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_uhid text := lower(trim(COALESCE(p_uhid, '')));
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF length(v_uhid) = 0 OR length(v_uhid) > 64 THEN RETURN NULL; END IF;

  SELECT jsonb_build_object(
    'id', pv.id, 'uhid', pv.uhid, 'patient_name', pv.patient_name, 'visit_number', pv.visit_number,
    'patient_type', pv.patient_type,
    'department_id', pv.department_id, 'department_name', d.name,
    'doctor_id', pv.doctor_id, 'doctor_name', doc.name,
    'admission_date', pv.admission_date, 'discharge_date', pv.discharge_date,
    'opd_visit_date', pv.opd_visit_date,
    'ward_type', pv.ward_type, 'room_number', pv.room_number,
    'has_feedback', EXISTS (SELECT 1 FROM feedback_responses fr WHERE fr.patient_visit_id = pv.id)
  ) INTO v_result
  FROM patient_visits pv
  LEFT JOIN departments d ON d.id = pv.department_id
  LEFT JOIN doctors doc ON doc.id = pv.doctor_id
  WHERE lower(trim(pv.uhid)) = v_uhid AND pv.is_archived = false
  ORDER BY
    EXISTS (SELECT 1 FROM feedback_responses fr WHERE fr.patient_visit_id = pv.id) ASC,
    COALESCE(pv.opd_visit_date, pv.discharge_date, pv.admission_date, pv.created_at::date) DESC,
    pv.created_at DESC
  LIMIT 1;

  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.lookup_patient_by_uhid(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_patient_by_uhid(text) TO authenticated;

-- 3. ADD DOCTOR WHILE FILLING FEEDBACK
CREATE OR REPLACE FUNCTION public.add_doctor_quick(p_name text, p_department_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_name text := regexp_replace(trim(COALESCE(p_name, '')), '\s+', ' ', 'g');
  v_existing record;
  v_new_id uuid;
  v_recent integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF length(v_name) < 3 OR length(v_name) > 80 THEN
    RAISE EXCEPTION 'Doctor name must be 3 to 80 characters';
  END IF;
  IF translate(v_name, '0123456789<>{}|;@#$%^&*=+_/"`~[]\', '') <> v_name THEN
    RAISE EXCEPTION 'Doctor name contains invalid characters';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM departments WHERE id = p_department_id AND is_active = true) THEN
    RAISE EXCEPTION 'Invalid department';
  END IF;

  SELECT id, name, department_id INTO v_existing
  FROM doctors
  WHERE is_active = true AND department_id = p_department_id AND lower(trim(name)) = lower(v_name)
  LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('id', v_existing.id, 'name', v_existing.name,
                              'department_id', v_existing.department_id, 'existing', true);
  END IF;

  SELECT count(*) INTO v_recent FROM audit_logs
  WHERE table_name = 'doctors' AND action = 'insert' AND changed_by = auth.uid()
    AND changed_at > now() - interval '1 day';
  IF v_recent >= 20 THEN
    RAISE EXCEPTION 'Daily limit for adding doctors reached. Please ask an admin.';
  END IF;

  INSERT INTO doctors (name, department_id, is_active)
  VALUES (v_name, p_department_id, true)
  RETURNING id INTO v_new_id;

  INSERT INTO audit_logs (table_name, record_id, action, changed_by, new_value, reason)
  VALUES ('doctors', v_new_id::text, 'insert', auth.uid(),
          jsonb_build_object('name', v_name, 'department_id', p_department_id),
          'Added by staff while filling feedback');

  RETURN jsonb_build_object('id', v_new_id, 'name', v_name, 'department_id', p_department_id, 'existing', false);
END;
$$;
REVOKE ALL ON FUNCTION public.add_doctor_quick(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_doctor_quick(text, uuid) TO authenticated;

-- 4. has_voice_note SYNC
CREATE OR REPLACE FUNCTION public.sync_has_voice_note() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE v_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN v_id := OLD.response_id; ELSE v_id := NEW.response_id; END IF;
  UPDATE feedback_responses
  SET has_voice_note = EXISTS (SELECT 1 FROM voice_notes WHERE response_id = v_id AND is_deleted = false)
  WHERE id = v_id;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_sync_has_voice_note ON voice_notes;
CREATE TRIGGER trg_sync_has_voice_note
  AFTER INSERT OR DELETE OR UPDATE OF is_deleted ON voice_notes
  FOR EACH ROW EXECUTE FUNCTION public.sync_has_voice_note();

UPDATE feedback_responses fr SET has_voice_note = true
WHERE fr.has_voice_note = false
  AND EXISTS (SELECT 1 FROM voice_notes vn WHERE vn.response_id = fr.id AND vn.is_deleted = false);

-- 5. VIEW FOR PATIENT VISITS PAGE
CREATE OR REPLACE VIEW public.patient_visits_with_status
WITH (security_invoker = true) AS
SELECT pv.*,
  EXISTS (SELECT 1 FROM feedback_responses fr WHERE fr.patient_visit_id = pv.id) AS has_feedback,
  (SELECT fr.id FROM feedback_responses fr WHERE fr.patient_visit_id = pv.id
     ORDER BY fr.submitted_at DESC LIMIT 1) AS feedback_response_id
FROM patient_visits pv;
GRANT SELECT ON public.patient_visits_with_status TO authenticated;
