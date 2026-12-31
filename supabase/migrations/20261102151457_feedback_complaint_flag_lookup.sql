/*
# Use an explicit complaint flag instead of hardcoded question position 11

1. Data
- Marks the existing "Any complaints or concerns" question (position 11, text type) as a complaint question by setting feedback_questions.is_complaint = true. Only that matching question is changed; no answers or responses are modified.

2. Function
- submit_feedback now creates a complaints record from the answer to the question flagged is_complaint, instead of whichever question sits at position 11.
- Function signature, validation and all other behaviour are unchanged.

3. Safety
- Idempotent: rerunning updates nothing new and the function replacement is applied only when the old lookup is present.
*/

UPDATE public.feedback_questions
SET is_complaint = true
WHERE order_index = 11
  AND type = 'text'
  AND is_complaint = false
  AND text_en ILIKE '%complain%';

DO $$
DECLARE
  v_def text;
  v_new text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'submit_feedback'
    AND pg_get_function_identity_arguments(p.oid) = 'p_session_id text, p_patient_id text, p_patient_name text, p_department_id uuid, p_doctor_id uuid, p_visit_category text, p_visit_from_date date, p_visit_to_date date, p_language text, p_overall_rating integer, p_recommendation_score integer, p_answers jsonb, p_ward_type text, p_room_number text, p_patient_visit_id uuid';

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'submit_feedback signature not found';
  END IF;

  IF position('q.order_index = 11' IN v_def) > 0 THEN
    v_new := replace(v_def, 'q.order_index = 11', 'q.is_complaint = true');
    EXECUTE v_new;
  END IF;
END $$;
