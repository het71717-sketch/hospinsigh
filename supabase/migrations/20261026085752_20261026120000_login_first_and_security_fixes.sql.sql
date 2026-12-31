/*
# Login-First Flow & Security Fixes

## Purpose
Converts Avron Insights from anonymous-kiosk submissions to a login-first model:
staff/admin must sign in before reaching the feedback kiosk. Closes several
privilege-escalation and overly-open RLS paths, fixes the voice-note upload
regex bug, hardens the submit_feedback RPC, widens the audit_logs action
constraint so events the app already logs stop failing silently, and makes
the change_feedback_status RPC trustworthy.

## 1. Helper functions
- public.is_admin()        — true when auth.uid() is an active admin profile
- public.is_active_user()  — true when auth.uid() is an active profile (staff or admin)
Both are SECURITY DEFINER, granted to authenticated only.

## 2. submit_feedback RPC
- Re-revoked from anon; granted to authenticated only.
- Re-created with two additions:
  (a) rejects when auth.uid() IS NULL or the caller is not an active user;
  (b) sets submitted_by = auth.uid() on the inserted feedback_responses row.
- Idempotent: CREATE OR REPLACE; signature unchanged.

## 3. Anonymous write paths removed
- Drops anon INSERT policies on feedback_responses, feedback_answers, voice_notes.
- Adds an authenticated-only INSERT policy on voice_notes gated by is_active_user().

## 4. Public-read policies tightened to authenticated
- departments, doctors, feedback_forms, feedback_form_versions, feedback_questions:
  replaces the old anon+authenticated public_read_* SELECT policies with
  authenticated-only ones. feedback_forms additionally requires is_active_user().

## 5. Admin-only writes on management tables
- departments, doctors, feedback_forms, feedback_form_versions, feedback_questions:
  INSERT/UPDATE/DELETE policies now require public.is_admin() (drops the old
  admin_* policies that used WITH CHECK (true), which let any staff member edit).

## 6. profiles privilege escalation closed
- Replaces profiles_update_own with a self-update policy plus a BEFORE UPDATE
  trigger prevent_profile_privilege_change that raises an exception if a
  non-admin changes role, is_active, email, or id.
- Adds profiles_update_admin for admin updates of any row.
- Switches profiles_insert_admin / profiles_delete_admin to use is_admin().
- The trigger also blocks an admin from demoting or deactivating the last
  remaining active admin.

## 7. feedback_responses / complaints / audit_logs / deletion_tokens
- feedback_responses UPDATE: USING/WITH CHECK (is_active_user()).
- complaints INSERT/UPDATE: WITH CHECK (is_active_user()).
- audit_logs INSERT: WITH CHECK (changed_by IS NULL OR changed_by = auth.uid())
  — stops forged changed_by.
- deletion_tokens admin policies: use is_admin().

## 8. Voice-notes storage bucket
- Drops the old patient_upload policy (its regex used '\\.webm' which, in a
  standard string, means "backslash + any char" and never matched real uploads).
- Adds voice_notes_staff_upload: authenticated + is_active_user() + correct
  regex '^voice-notes/[0-9a-fA-F-]+\.webm$'.
- Replaces voice_notes_staff_read to use is_active_user() and drop the dead
  'md' role reference.

## 9. audit_logs action constraint widened
- Drops the old CHECK and adds one that allows: insert, update, delete,
  export, bulk_export, print, login, logout, password_change, user_created,
  status_change, publish_form, role_change, user_deactivated.

## 10. change_feedback_status RPC hardened
- Re-created to ignore caller-supplied p_changed_by / p_changed_by_name and
  instead use auth.uid() and the profile's full_name. Requires is_active_user().
- Validates p_new_status IN ('pending','reviewed','resolved','flagged').

All statements are idempotent (DROP POLICY IF EXISTS / CREATE OR REPLACE /
ADD CONSTRAINT IF NOT EXISTS).
*/

-- ============================================================
-- 1. HELPER FUNCTIONS
-- ============================================================

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin' AND is_active = true
  )
$$;

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_active = true
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_active_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_user() TO authenticated;

-- ============================================================
-- 2. submit_feedback RPC: authenticated active staff only + submitted_by
-- ============================================================

REVOKE EXECUTE ON FUNCTION public.submit_feedback(text,text,text,uuid,uuid,text,date,date,text,integer,integer,jsonb) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.submit_feedback(text,text,text,uuid,uuid,text,date,date,text,integer,integer,jsonb) TO authenticated;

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
  -- Authorization: caller must be a signed-in active staff/admin
  IF auth.uid() IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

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

  -- Insert the response (submitted_by = auth.uid())
  INSERT INTO feedback_responses (
    form_id, form_version_id, patient_id, patient_name,
    doctor_id, doctor_name_raw, department_id, department_name_raw,
    visit_type, visit_date, visit_category, visit_from_date, visit_to_date,
    currently_admitted, language, overall_rating, recommendation_score,
    has_voice_note, session_id, submitted_by
  ) VALUES (
    v_form_id, v_form_version_id, trim(p_patient_id), trim(p_patient_name),
    p_doctor_id, v_doc_name, p_department_id, v_dept_name,
    p_visit_category, p_visit_from_date, p_visit_category, p_visit_from_date,
    CASE WHEN p_visit_category = 'OPD' THEN p_visit_from_date ELSE p_visit_to_date END,
    false, p_language, p_overall_rating, p_recommendation_score,
    false, p_session_id, auth.uid()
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

-- ============================================================
-- 3. REMOVE ANONYMOUS WRITE PATHS
-- ============================================================

DROP POLICY IF EXISTS "anon_insert_responses"   ON public.feedback_responses;
DROP POLICY IF EXISTS "anon_insert_answers"     ON public.feedback_answers;
DROP POLICY IF EXISTS "anon_insert_voice_notes" ON public.voice_notes;

DROP POLICY IF EXISTS "staff_insert_voice_notes" ON public.voice_notes;
CREATE POLICY "staff_insert_voice_notes" ON public.voice_notes
  FOR INSERT TO authenticated WITH CHECK (public.is_active_user());

-- ============================================================
-- 4. PUBLIC-READ POLICIES TIGHTENED TO AUTHENTICATED
-- ============================================================

-- departments
DROP POLICY IF EXISTS "public_read_departments" ON public.departments;
DROP POLICY IF EXISTS "departments_read_authenticated" ON public.departments;
CREATE POLICY "departments_read_authenticated" ON public.departments
  FOR SELECT TO authenticated USING (true);

-- doctors
DROP POLICY IF EXISTS "public_read_doctors" ON public.doctors;
DROP POLICY IF EXISTS "doctors_read_authenticated" ON public.doctors;
CREATE POLICY "doctors_read_authenticated" ON public.doctors
  FOR SELECT TO authenticated USING (true);

-- feedback_forms
DROP POLICY IF EXISTS "public_read_active_forms" ON public.feedback_forms;
DROP POLICY IF EXISTS "feedback_forms_read_authenticated" ON public.feedback_forms;
CREATE POLICY "feedback_forms_read_authenticated" ON public.feedback_forms
  FOR SELECT TO authenticated USING (public.is_active_user());

-- feedback_form_versions
DROP POLICY IF EXISTS "public_read_form_versions" ON public.feedback_form_versions;
DROP POLICY IF EXISTS "feedback_form_versions_read_authenticated" ON public.feedback_form_versions;
CREATE POLICY "feedback_form_versions_read_authenticated" ON public.feedback_form_versions
  FOR SELECT TO authenticated USING (true);

-- feedback_questions
DROP POLICY IF EXISTS "public_read_questions" ON public.feedback_questions;
DROP POLICY IF EXISTS "feedback_questions_read_authenticated" ON public.feedback_questions;
CREATE POLICY "feedback_questions_read_authenticated" ON public.feedback_questions
  FOR SELECT TO authenticated USING (true);

-- ============================================================
-- 5. ADMIN-ONLY WRITES ON MANAGEMENT TABLES
-- ============================================================

-- departments
DROP POLICY IF EXISTS "admin_insert_departments" ON public.departments;
DROP POLICY IF EXISTS "admin_update_departments" ON public.departments;
DROP POLICY IF EXISTS "admin_delete_departments" ON public.departments;
CREATE POLICY "admin_insert_departments" ON public.departments
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "admin_update_departments" ON public.departments
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "admin_delete_departments" ON public.departments
  FOR DELETE TO authenticated USING (public.is_admin());

-- doctors
DROP POLICY IF EXISTS "admin_insert_doctors" ON public.doctors;
DROP POLICY IF EXISTS "admin_update_doctors" ON public.doctors;
DROP POLICY IF EXISTS "admin_delete_doctors" ON public.doctors;
CREATE POLICY "admin_insert_doctors" ON public.doctors
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "admin_update_doctors" ON public.doctors
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "admin_delete_doctors" ON public.doctors
  FOR DELETE TO authenticated USING (public.is_admin());

-- feedback_forms
DROP POLICY IF EXISTS "admin_insert_forms" ON public.feedback_forms;
DROP POLICY IF EXISTS "admin_update_forms" ON public.feedback_forms;
DROP POLICY IF EXISTS "admin_delete_forms" ON public.feedback_forms;
CREATE POLICY "admin_insert_forms" ON public.feedback_forms
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "admin_update_forms" ON public.feedback_forms
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "admin_delete_forms" ON public.feedback_forms
  FOR DELETE TO authenticated USING (public.is_admin());

-- feedback_form_versions
DROP POLICY IF EXISTS "admin_insert_form_versions" ON public.feedback_form_versions;
CREATE POLICY "admin_insert_form_versions" ON public.feedback_form_versions
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());

-- feedback_questions
DROP POLICY IF EXISTS "admin_insert_questions" ON public.feedback_questions;
DROP POLICY IF EXISTS "admin_update_questions" ON public.feedback_questions;
DROP POLICY IF EXISTS "admin_delete_questions" ON public.feedback_questions;
CREATE POLICY "admin_insert_questions" ON public.feedback_questions
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "admin_update_questions" ON public.feedback_questions
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "admin_delete_questions" ON public.feedback_questions
  FOR DELETE TO authenticated USING (public.is_admin());

-- ============================================================
-- 6. PROFILES PRIVILEGE ESCALATION CLOSED
-- ============================================================

-- Self-update stays, but the trigger below blocks privilege fields
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Admin can update any profile
DROP POLICY IF EXISTS "profiles_update_admin" ON public.profiles;
CREATE POLICY "profiles_update_admin" ON public.profiles
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Admin-only insert/delete
DROP POLICY IF EXISTS "profiles_insert_admin" ON public.profiles;
CREATE POLICY "profiles_insert_admin" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "profiles_delete_admin" ON public.profiles;
CREATE POLICY "profiles_delete_admin" ON public.profiles
  FOR DELETE TO authenticated USING (public.is_admin());

-- Trigger: block non-admin changes to role/is_active/email/id,
-- and block demoting/deactivating the last active admin.
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_active_admins int;
BEGIN
  -- Allow service_role to do anything (used by register route, etc.)
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- Non-admins cannot change privilege fields
  IF NOT public.is_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Only admins can change role';
    END IF;
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Only admins can change active status';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Only admins can change email';
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'ID cannot be changed';
    END IF;
  END IF;

  -- Nobody (including admins) may demote or deactivate the last active admin
  IF (OLD.role = 'admin' AND OLD.is_active = true)
     AND (NEW.role <> 'admin' OR NEW.is_active = false) THEN
    SELECT count(*) INTO v_active_admins
    FROM public.profiles
    WHERE role = 'admin' AND is_active = true AND id <> OLD.id;
    IF v_active_admins = 0 THEN
      RAISE EXCEPTION 'Cannot demote or deactivate the last remaining active admin';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_profile_privilege_change ON public.profiles;
CREATE TRIGGER prevent_profile_privilege_change
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_privilege_change();

-- ============================================================
-- 7. FEEDBACK_RESPONSES / COMPLAINTS / AUDIT_LOGS / DELETION_TOKENS
-- ============================================================

-- feedback_responses UPDATE: active user only
DROP POLICY IF EXISTS "auth_update_responses" ON public.feedback_responses;
CREATE POLICY "auth_update_responses" ON public.feedback_responses
  FOR UPDATE TO authenticated USING (public.is_active_user()) WITH CHECK (public.is_active_user());

-- complaints insert/update: active user only
DROP POLICY IF EXISTS "auth_insert_complaints" ON public.complaints;
CREATE POLICY "auth_insert_complaints" ON public.complaints
  FOR INSERT TO authenticated WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "auth_update_complaints" ON public.complaints;
CREATE POLICY "auth_update_complaints" ON public.complaints
  FOR UPDATE TO authenticated USING (public.is_active_user()) WITH CHECK (public.is_active_user());

-- audit_logs insert: cannot forge changed_by
DROP POLICY IF EXISTS "audit_logs_insert_auth" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_auth" ON public.audit_logs
  FOR INSERT TO authenticated WITH CHECK (changed_by IS NULL OR changed_by = auth.uid());

-- deletion_tokens admin policies: use is_admin()
DROP POLICY IF EXISTS "del_token_admin_all" ON public.deletion_tokens;
CREATE POLICY "del_token_admin_all" ON public.deletion_tokens
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "del_token_insert_admin" ON public.deletion_tokens;
CREATE POLICY "del_token_insert_admin" ON public.deletion_tokens
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "del_token_update_admin" ON public.deletion_tokens;
CREATE POLICY "del_token_update_admin" ON public.deletion_tokens
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "del_token_delete_admin" ON public.deletion_tokens;
CREATE POLICY "del_token_delete_admin" ON public.deletion_tokens
  FOR DELETE TO authenticated USING (public.is_admin());

-- ============================================================
-- 8. VOICE-NOTES STORAGE BUCKET
-- ============================================================

-- Fix the broken regex: '\\.webm' (backslash+anychar) -> '\.webm' (dot+webm)
DROP POLICY IF EXISTS "voice_notes_patient_upload" ON storage.objects;
DROP POLICY IF EXISTS "voice_notes_staff_upload" ON storage.objects;
CREATE POLICY "voice_notes_staff_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'voice-notes'
    AND public.is_active_user()
    AND name ~ '^voice-notes/[0-9a-fA-F-]+\.webm$'
  );

-- Staff read: drop dead 'md' role, use is_active_user()
DROP POLICY IF EXISTS "voice_notes_staff_read" ON storage.objects;
CREATE POLICY "voice_notes_staff_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'voice-notes'
    AND public.is_active_user()
  );

-- ============================================================
-- 9. AUDIT_LOGS ACTION CONSTRAINT WIDENED
-- ============================================================

ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_action_check;
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_action_check CHECK (action IN (
  'insert','update','delete','export','bulk_export','print',
  'login','logout','password_change','user_created','status_change',
  'publish_form','role_change','user_deactivated'
));

-- ============================================================
-- 10. CHANGE_FEEDBACK_STATUS RPC HARDENED
-- ============================================================

CREATE OR REPLACE FUNCTION public.change_feedback_status(
  p_response_id uuid,
  p_new_status text,
  p_changed_by uuid DEFAULT NULL,      -- ignored; uses auth.uid()
  p_changed_by_name text DEFAULT NULL, -- ignored; uses profile full_name
  p_notes text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_old_status text;
  v_actor_name text;
BEGIN
  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_new_status NOT IN ('pending','reviewed','resolved','flagged') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  SELECT status INTO v_old_status FROM public.feedback_responses WHERE id = p_response_id;
  IF v_old_status IS NULL THEN
    RAISE EXCEPTION 'Feedback response not found';
  END IF;

  SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = auth.uid();

  UPDATE public.feedback_responses SET status = p_new_status WHERE id = p_response_id;

  INSERT INTO public.feedback_status_history (response_id, old_status, new_status, changed_by, changed_by_name, notes)
  VALUES (p_response_id, v_old_status, p_new_status, auth.uid(), v_actor_name, p_notes);

  INSERT INTO public.audit_logs (table_name, record_id, action, changed_by, changed_by_name, new_value, reason)
  VALUES ('feedback_responses', p_response_id::text, 'status_change', auth.uid(), v_actor_name,
    jsonb_build_object('old', v_old_status, 'new', p_new_status), p_notes);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.change_feedback_status(uuid, text, uuid, text, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.change_feedback_status(uuid, text, uuid, text, text) TO authenticated;
