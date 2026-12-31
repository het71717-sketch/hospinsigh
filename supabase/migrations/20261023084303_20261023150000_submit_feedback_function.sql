/*
# Add submit_feedback function for anonymous patient submissions

## Purpose
Patient feedback is submitted by anonymous kiosk users (no login). RLS allows
anon to INSERT into feedback_responses and feedback_answers, but NOT to SELECT.
The original frontend called .insert().select('id').single() — the insert
succeeded but the select-return was blocked by RLS, so the browser received
null and showed "Submission failed."

This migration adds a SECURITY DEFINER PL/pgSQL function that:
1. Validates the department, doctor, and form references.
2. Inserts the feedback_response row.
3. Inserts all feedback_answer rows atomically.
4. Creates a complaint row if the complaint question has text.
5. Returns the new response UUID only (no patient data exposed).

Idempotency: if a response with the same session_id already exists, it returns
that existing ID instead of creating a duplicate.

## Security
- SECURITY DEFINER: runs with the table owner's privileges, bypassing RLS
  for the duration of the call. This is necessary to read back the inserted
  row's generated UUID.
- EXECUTE is revoked from PUBLIC and granted only to anon + authenticated,
  so only the patient kiosk (anon) and staff (authenticated) can call it.
- The function returns only a UUID — no patient names, IDs, or other
  personally identifiable information is exposed to the caller.
- search_path is set to 'public' to prevent path injection.
- No existing RLS policies are changed. No existing data is altered.

## New database objects
- Function: public.submit_feedback (SECURITY DEFINER, returns uuid)
*/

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
  p_answers jsonb DEFAULT '[]'::jsonb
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
    has_voice_note, session_id
  ) VALUES (
    v_form_id, v_form_version_id, trim(p_patient_id), trim(p_patient_name),
    p_doctor_id, v_doc_name, p_department_id, v_dept_name,
    p_visit_category, p_visit_from_date, p_visit_category, p_visit_from_date,
    CASE WHEN p_visit_category = 'OPD' THEN p_visit_from_date ELSE p_visit_to_date END,
    false, p_language, p_overall_rating, p_recommendation_score,
    false, p_session_id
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

-- Lock down execution: only anon (patient kiosk) and authenticated (staff) can call
REVOKE EXECUTE ON FUNCTION public.submit_feedback(text, text, text, uuid, uuid, text, date, date, text, integer, integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_feedback(text, text, text, uuid, uuid, text, date, date, text, integer, integer, jsonb) TO anon, authenticated;
