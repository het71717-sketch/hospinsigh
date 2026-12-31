/*
# Fix feedback form selection and publish the IPD form version

1. Existing data repaired
- Creates one published version for the existing active IPD form when it has none.
- Sets the IPD form's active version to that version.
- Preserves all existing questions and responses.

2. Submit function behavior
- The existing `submit_feedback` function now selects the OPD form for `OPD` visits and the IPD form for `INPATIENT` visits.
- No authorization, validation, or row-level security rules are weakened.

3. Safety
- The migration is idempotent and does not delete or modify existing feedback records.
- The function replacement is limited to the incorrect active-form lookup.
*/

DO $$
DECLARE
  v_form_id uuid;
  v_version_id uuid;
  v_snapshot jsonb;
  v_function_def text;
BEGIN
  SELECT id INTO v_form_id
  FROM public.feedback_forms
  WHERE form_type = 'IPD'
  ORDER BY created_at
  LIMIT 1;

  IF v_form_id IS NOT NULL THEN
    SELECT active_version_id INTO v_version_id
    FROM public.feedback_forms
    WHERE id = v_form_id;

    IF v_version_id IS NULL THEN
      SELECT jsonb_build_object(
        'form', to_jsonb(f),
        'questions', COALESCE(jsonb_agg(to_jsonb(q) ORDER BY q.order_index) FILTER (WHERE q.id IS NOT NULL), '[]'::jsonb)
      )
      INTO v_snapshot
      FROM public.feedback_forms f
      LEFT JOIN public.feedback_questions q ON q.form_id = f.id AND q.is_active = true
      WHERE f.id = v_form_id
      GROUP BY f.id;

      SELECT id INTO v_version_id
      FROM public.feedback_form_versions
      WHERE form_id = v_form_id
      ORDER BY version_number DESC
      LIMIT 1;

      IF v_version_id IS NULL THEN
        v_version_id := gen_random_uuid();
        INSERT INTO public.feedback_form_versions (id, form_id, version_number, published_at, snapshot)
        VALUES (v_version_id, v_form_id, 1, now(), COALESCE(v_snapshot, '{}'::jsonb));
      END IF;

      UPDATE public.feedback_forms
      SET active_version_id = v_version_id, is_draft = false, updated_at = now()
      WHERE id = v_form_id;
    END IF;
  END IF;

  SELECT pg_get_functiondef(p.oid)
  INTO v_function_def
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'submit_feedback'
    AND pg_get_function_identity_arguments(p.oid) = 'p_session_id text, p_patient_id text, p_patient_name text, p_department_id uuid, p_doctor_id uuid, p_visit_category text, p_visit_from_date date, p_visit_to_date date, p_language text, p_overall_rating integer, p_recommendation_score integer, p_answers jsonb, p_ward_type text, p_room_number text, p_patient_visit_id uuid';

  IF v_function_def IS NULL THEN
    RAISE EXCEPTION 'Expected submit_feedback function signature was not found';
  END IF;

  v_function_def := replace(
    v_function_def,
    'SELECT id, active_version_id INTO v_form_id, v_form_version_id FROM feedback_forms WHERE is_active = true LIMIT 1;',
    'SELECT id, active_version_id INTO v_form_id, v_form_version_id FROM feedback_forms WHERE is_active = true AND form_type = CASE WHEN p_visit_category = ''INPATIENT'' THEN ''IPD'' ELSE ''OPD'' END LIMIT 1;'
  );

  IF v_function_def = pg_get_functiondef((SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'submit_feedback' AND pg_get_function_identity_arguments(p.oid) = 'p_session_id text, p_patient_id text, p_patient_name text, p_department_id uuid, p_doctor_id uuid, p_visit_category text, p_visit_from_date date, p_visit_to_date date, p_language text, p_overall_rating integer, p_recommendation_score integer, p_answers jsonb, p_ward_type text, p_room_number text, p_patient_visit_id uuid')) THEN
    RAISE EXCEPTION 'submit_feedback form selection was not updated';
  END IF;

  EXECUTE v_function_def;
END $$;
