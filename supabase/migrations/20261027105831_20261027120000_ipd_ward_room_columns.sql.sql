/*
# Add ward_type and room_number columns for IPD feedback

## Purpose
The Avron Insights patient feedback system needs to capture Ward Type and
Room Number for inpatient (IPD) visits. These fields are required only for
IPD submissions; OPD submissions continue to work without them. Existing
feedback records remain intact (both new columns are nullable).

## New Columns
### feedback_responses
- ward_type (text, nullable): one of 'General Ward', 'Twin Sharing',
  'Single Room', 'Deluxe', 'Suite', 'ICU', 'Isolation'. Only set for IPD.
- room_number (text, nullable): the room number string, e.g. '201'. Only set
  for IPD and must belong to the selected ward type.

## Validation
Server-side validation is enforced in the submit_feedback PL/pgSQL function
(updated in a separate migration step here). The CHECK constraint on
feedback_responses is intentionally NOT added to allow OPD rows to have NULL
ward_type/room_number; the function validates IPD rows before insert.

## Security
- No new tables. No RLS policy changes — feedback_responses already has
  appropriate INSERT (anon, authenticated) and SELECT (authenticated) policies.
- The submit_feedback function is SECURITY DEFINER and already validated
  inputs before insert; ward/room validation is added to the same function.

## Important notes
- Existing OPD submissions and feedback history are unchanged.
- room_number is stored as TEXT to preserve identifiers exactly as supplied.
*/

ALTER TABLE feedback_responses
  ADD COLUMN IF NOT EXISTS ward_type text,
  ADD COLUMN IF NOT EXISTS room_number text;

CREATE INDEX IF NOT EXISTS idx_feedback_responses_ward_type
  ON feedback_responses(ward_type) WHERE ward_type IS NOT NULL;

-- Update submit_feedback to accept and validate ward_type / room_number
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
  p_room_number text DEFAULT NULL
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
  v_today date := CURRENT_DATE;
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
  -- Basic validation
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

  -- Ward / room validation (IPD only)
  v_ward_type := NULLIF(trim(COALESCE(p_ward_type, '')), '');
  v_room_number := NULLIF(trim(COALESCE(p_room_number, '')), '');

  IF p_visit_category = 'INPATIENT' THEN
    IF v_ward_type IS NULL THEN
      RAISE EXCEPTION 'Ward type is required for inpatient visits';
    END IF;
    IF v_room_number IS NULL THEN
      RAISE EXCEPTION 'Room number is required for inpatient visits';
    END IF;
    -- Validate ward type against allowed list
    IF v_ward_type NOT IN ('General Ward','Twin Sharing','Single Room','Deluxe','Suite','ICU','Isolation') THEN
      RAISE EXCEPTION 'Invalid ward type';
    END IF;
    -- Validate room belongs to ward type (room numbers are prefixed by floor)
    v_valid_room := false;
    IF v_ward_type = 'General Ward' AND v_room_number IN (
      '201','202','203','204','205','206','207','208','209','210',
      '301','302','303','304','305','306','307','308','309','310'
    ) THEN v_valid_room := true;
    ELSIF v_ward_type = 'Twin Sharing' AND v_room_number IN (
      '211','212','213','214','215','216','311','312','313','314','315','316'
    ) THEN v_valid_room := true;
    ELSIF v_ward_type = 'Single Room' AND v_room_number IN (
      '401','402','403','404','405','501','502','503','504','505'
    ) THEN v_valid_room := true;
    ELSIF v_ward_type = 'Deluxe' AND v_room_number IN (
      '406','407','506','507'
    ) THEN v_valid_room := true;
    ELSIF v_ward_type = 'Suite' AND v_room_number IN (
      '408','409','508','509'
    ) THEN v_valid_room := true;
    ELSIF v_ward_type = 'ICU' AND v_room_number IN (
      '601','602','603','604','605','606','607','608'
    ) THEN v_valid_room := true;
    ELSIF v_ward_type = 'Isolation' AND v_room_number IN (
      '609','610','611'
    ) THEN v_valid_room := true;
    END IF;
    IF NOT v_valid_room THEN
      RAISE EXCEPTION 'Room number does not belong to selected ward type';
    END IF;
  ELSE
    -- OPD: ignore any ward/room supplied
    v_ward_type := NULL;
    v_room_number := NULL;
  END IF;

  -- Idempotency: return existing response for this session
  SELECT id INTO v_existing_id FROM feedback_responses WHERE session_id = p_session_id LIMIT 1;
  IF v_existing_id IS NOT NULL THEN
    RETURN v_existing_id;
  END IF;

  -- Validate department
  SELECT name INTO v_dept_name FROM departments WHERE id = p_department_id AND is_active = true;
  IF v_dept_name IS NULL THEN
    RAISE EXCEPTION 'Invalid department';
  END IF;

  -- Validate doctor belongs to department
  SELECT name, department_id INTO v_doc_name, v_doctor_dept FROM doctors WHERE id = p_doctor_id AND is_active = true;
  IF v_doc_name IS NULL THEN
    RAISE EXCEPTION 'Invalid doctor';
  END IF;
  IF v_doctor_dept IS NOT NULL AND v_doctor_dept <> p_department_id THEN
    RAISE EXCEPTION 'Doctor does not belong to selected department';
  END IF;

  -- Get active form
  SELECT id, active_version_id INTO v_form_id, v_form_version_id FROM feedback_forms WHERE is_active = true LIMIT 1;
  IF v_form_id IS NULL THEN
    RAISE EXCEPTION 'No active feedback form';
  END IF;

  -- Insert the response
  INSERT INTO feedback_responses (
    form_id, form_version_id, patient_id, patient_name,
    doctor_id, doctor_name_raw, department_id, department_name_raw,
    visit_type, visit_date, visit_category, visit_from_date, visit_to_date,
    currently_admitted, language, overall_rating, recommendation_score,
    has_voice_note, session_id, ward_type, room_number
  ) VALUES (
    v_form_id, v_form_version_id, trim(p_patient_id), trim(p_patient_name),
    p_doctor_id, v_doc_name, p_department_id, v_dept_name,
    p_visit_category, p_visit_from_date, p_visit_category, p_visit_from_date,
    CASE WHEN p_visit_category = 'OPD' THEN p_visit_from_date ELSE p_visit_to_date END,
    false, p_language, p_overall_rating, p_recommendation_score,
    false, p_session_id, v_ward_type, v_room_number
  ) RETURNING id INTO v_response_id;

  -- Insert answers
  FOR v_answer IN SELECT * FROM jsonb_array_elements(p_answers)
  LOOP
    v_question_id := (v_answer ->> 'questionId')::uuid;
    v_text_value := v_answer ->> 'textValue';
    v_rating_value := NULLIF(v_answer ->> 'ratingValue', '')::integer;
    v_is_na := COALESCE((v_answer ->> 'isNa')::boolean, false);

    IF v_text_value = '' THEN v_text_value := NULL; END IF;

    INSERT INTO feedback_answers (response_id, question_id, question_snapshot, answer_value, rating_value, is_na)
    SELECT
      v_response_id,
      q.id,
      to_jsonb(q),
      v_text_value,
      v_rating_value,
      v_is_na
    FROM feedback_questions q
    WHERE q.id = v_question_id AND q.form_id = v_form_id;
  END LOOP;

  -- Insert complaint if complaint question (order_index = 11) has text
  SELECT a.answer_value INTO v_complaint_text
  FROM feedback_answers a
  JOIN feedback_questions q ON q.id = a.question_id
  WHERE a.response_id = v_response_id AND q.order_index = 11 AND a.answer_value IS NOT NULL;

  IF v_complaint_text IS NOT NULL AND length(trim(v_complaint_text)) > 0 THEN
    INSERT INTO complaints (response_id, description, status, priority)
    VALUES (v_response_id, v_complaint_text, 'open', 'normal');
  END IF;

  RETURN v_response_id;
END;
$$;

-- Re-grant execution (REPLACE drops prior grants on the new signature)
REVOKE EXECUTE ON FUNCTION public.submit_feedback(
  text, text, text, uuid, uuid, text, date, date, text, integer, integer, jsonb, text, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_feedback(
  text, text, text, uuid, uuid, text, date, date, text, integer, integer, jsonb, text, text
) TO anon, authenticated;
