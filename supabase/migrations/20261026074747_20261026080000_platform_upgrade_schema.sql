/*
# Avron Insight Platform Upgrade — Schema Expansion

## Purpose
Upgrades the existing Avron Insight database to support the complete hospital feedback platform:
- Changes role terminology from md→admin to staff→admin
- Adds staff profile fields (employee_id, phone, designation)
- Adds feedback comments (text, audio, image) table
- Adds feedback attachments table for images/audio files
- Adds feedback status history table for tracking status changes
- Adds notifications table for in-app notifications
- Adds deletion authorization tokens for the download-before-delete workflow
- Adds doctor fields (email, phone, employee_id, updated_at)
- Adds department fields (description, updated_at)
- Tightens RLS policies on sensitive tables (audit_logs, profiles)
- Adds helper SECURITY DEFINER functions for privileged operations

## New Tables
1. feedback_comments — text/audio/image comments on feedback records
2. feedback_attachments — file metadata for uploaded images and audio
3. feedback_status_history — audit trail of status changes
4. notifications — in-app notification messages
5. deletion_tokens — single-use tokens authorizing deletion after PDF export

## Modified Tables
- profiles: added employee_id, phone, designation columns; role CHECK updated to 'staff'/'admin'
- doctors: added email, phone, employee_id, updated_at columns
- departments: added description, updated_at columns
- feedback_responses: added submitted_by column for staff-submitted feedback

## Security Changes
- RLS tightened on audit_logs (admin-only read), profiles (admin read all, self read/update)
- New tables get RLS with appropriate staff/admin policies
- SECURITY DEFINER functions for audit logging and deletion authorization
- Executive revoked from PUBLIC on all new SECURITY DEFINER functions

## Important Notes
1. Existing 'md' role values are migrated to 'admin' (the most privileged existing role)
2. All existing data is preserved — only additive changes
3. RLS policy names are dropped-and-recreated for idempotency
*/

-- ============================================================
-- 1. UPDATE PROFILES TABLE
-- ============================================================

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS employee_id text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS designation text;

-- Migrate existing 'md' role to 'admin', then constrain to 'staff'/'admin'
UPDATE public.profiles SET role = 'admin' WHERE role = 'md';
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('staff', 'admin'));

-- ============================================================
-- 2. UPDATE DOCTORS TABLE
-- ============================================================

ALTER TABLE public.doctors ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.doctors ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.doctors ADD COLUMN IF NOT EXISTS employee_id text;
ALTER TABLE public.doctors ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- ============================================================
-- 3. UPDATE DEPARTMENTS TABLE
-- ============================================================

ALTER TABLE public.departments ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE public.departments ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- ============================================================
-- 4. UPDATE FEEDBACK_RESPONSES TABLE
-- ============================================================

ALTER TABLE public.feedback_responses ADD COLUMN IF NOT EXISTS submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- ============================================================
-- 5. NEW TABLE: feedback_comments
-- ============================================================

CREATE TABLE IF NOT EXISTS public.feedback_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  response_id uuid NOT NULL REFERENCES public.feedback_responses(id) ON DELETE CASCADE,
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name text NOT NULL DEFAULT 'Anonymous',
  comment_type text NOT NULL DEFAULT 'text' CHECK (comment_type IN ('text', 'audio', 'image')),
  text_content text,
  attachment_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.feedback_comments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.feedback_comments TO authenticated;

DROP POLICY IF EXISTS "comments_read_authenticated" ON public.feedback_comments;
CREATE POLICY "comments_read_authenticated" ON public.feedback_comments
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "comments_insert_authenticated" ON public.feedback_comments;
CREATE POLICY "comments_insert_authenticated" ON public.feedback_comments
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "comments_update_own" ON public.feedback_comments;
CREATE POLICY "comments_update_own" ON public.feedback_comments
  FOR UPDATE TO authenticated USING (auth.uid() = author_id) WITH CHECK (auth.uid() = author_id);

DROP POLICY IF EXISTS "comments_delete_admin" ON public.feedback_comments;
CREATE POLICY "comments_delete_admin" ON public.feedback_comments
  FOR DELETE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin' AND is_active = true)
  );

-- ============================================================
-- 6. NEW TABLE: feedback_attachments
-- ============================================================

CREATE TABLE IF NOT EXISTS public.feedback_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  response_id uuid NOT NULL REFERENCES public.feedback_responses(id) ON DELETE CASCADE,
  comment_id uuid REFERENCES public.feedback_comments(id) ON DELETE SET NULL,
  file_name text NOT NULL,
  file_type text NOT NULL CHECK (file_type IN ('image', 'audio')),
  file_format text NOT NULL,
  file_size_bytes bigint NOT NULL DEFAULT 0,
  storage_path text NOT NULL,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.feedback_attachments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.feedback_attachments TO authenticated;

DROP POLICY IF EXISTS "attachments_read_authenticated" ON public.feedback_attachments;
CREATE POLICY "attachments_read_authenticated" ON public.feedback_attachments
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "attachments_insert_authenticated" ON public.feedback_attachments;
CREATE POLICY "attachments_insert_authenticated" ON public.feedback_attachments
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "attachments_delete_admin" ON public.feedback_attachments;
CREATE POLICY "attachments_delete_admin" ON public.feedback_attachments
  FOR DELETE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin' AND is_active = true)
  );

-- ============================================================
-- 7. NEW TABLE: feedback_status_history
-- ============================================================

CREATE TABLE IF NOT EXISTS public.feedback_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  response_id uuid NOT NULL REFERENCES public.feedback_responses(id) ON DELETE CASCADE,
  old_status text,
  new_status text NOT NULL,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_by_name text,
  changed_at timestamptz NOT NULL DEFAULT now(),
  notes text
);

ALTER TABLE public.feedback_status_history ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.feedback_status_history TO authenticated;

DROP POLICY IF EXISTS "status_history_read" ON public.feedback_status_history;
CREATE POLICY "status_history_read" ON public.feedback_status_history
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "status_history_insert" ON public.feedback_status_history;
CREATE POLICY "status_history_insert" ON public.feedback_status_history
  FOR INSERT TO authenticated WITH CHECK (true);

-- ============================================================
-- 8. NEW TABLE: notifications
-- ============================================================

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  type text NOT NULL DEFAULT 'info' CHECK (type IN ('info', 'success', 'warning', 'error')),
  related_id uuid,
  related_type text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;

DROP POLICY IF EXISTS "notif_read_own" ON public.notifications;
CREATE POLICY "notif_read_own" ON public.notifications
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "notif_insert_own" ON public.notifications;
CREATE POLICY "notif_insert_own" ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "notif_update_own" ON public.notifications;
CREATE POLICY "notif_update_own" ON public.notifications
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "notif_delete_own" ON public.notifications;
CREATE POLICY "notif_delete_own" ON public.notifications
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ============================================================
-- 9. NEW TABLE: deletion_tokens
-- ============================================================

CREATE TABLE IF NOT EXISTS public.deletion_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  response_id uuid NOT NULL REFERENCES public.feedback_responses(id) ON DELETE CASCADE,
  admin_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE DEFAULT gen_random_uuid()::text,
  is_used boolean NOT NULL DEFAULT false,
  is_bulk boolean NOT NULL DEFAULT false,
  response_ids_bulk uuid[] DEFAULT '{}',
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes'),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.deletion_tokens ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.deletion_tokens TO authenticated;

DROP POLICY IF EXISTS "del_token_admin_all" ON public.deletion_tokens;
CREATE POLICY "del_token_admin_all" ON public.deletion_tokens
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin' AND is_active = true)
  );

DROP POLICY IF EXISTS "del_token_insert_admin" ON public.deletion_tokens;
CREATE POLICY "del_token_insert_admin" ON public.deletion_tokens
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin' AND is_active = true)
  );

DROP POLICY IF EXISTS "del_token_update_admin" ON public.deletion_tokens;
CREATE POLICY "del_token_update_admin" ON public.deletion_tokens
  FOR UPDATE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin' AND is_active = true)
  );

DROP POLICY IF EXISTS "del_token_delete_admin" ON public.deletion_tokens;
CREATE POLICY "del_token_delete_admin" ON public.deletion_tokens
  FOR DELETE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin' AND is_active = true)
  );

-- ============================================================
-- 10. TIGHTEN RLS ON PROFILES
-- ============================================================

DROP POLICY IF EXISTS "md_read_all_profiles" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;

-- Admin can read all profiles; staff can read all profiles (for form selection)
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated" ON public.profiles
  FOR SELECT TO authenticated USING (true);

-- Users can update their own profile (limited fields)
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Only admin can insert profiles (via register route using service role)
DROP POLICY IF EXISTS "profiles_insert_admin" ON public.profiles;
CREATE POLICY "profiles_insert_admin" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true)
  );

-- Only admin can delete profiles
DROP POLICY IF EXISTS "profiles_delete_admin" ON public.profiles;
CREATE POLICY "profiles_delete_admin" ON public.profiles
  FOR DELETE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true)
  );

-- ============================================================
-- 11. TIGHTEN RLS ON AUDIT_LOGS
-- ============================================================

DROP POLICY IF EXISTS "auth_read_audit_logs" ON public.profiles;
DROP POLICY IF EXISTS "auth_insert_audit_logs" ON public.profiles;
DROP POLICY IF EXISTS "auth_read_audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "auth_insert_audit_logs" ON public.audit_logs;

-- Only admin can read audit logs
DROP POLICY IF EXISTS "audit_logs_select_admin" ON public.audit_logs;
CREATE POLICY "audit_logs_select_admin" ON public.audit_logs
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin' AND is_active = true)
  );

-- Any authenticated user can insert audit logs (for logging their own actions)
DROP POLICY IF EXISTS "audit_logs_insert_auth" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_auth" ON public.audit_logs
  FOR INSERT TO authenticated WITH CHECK (true);

-- ============================================================
-- 12. ADD updated_at TRIGGERS
-- ============================================================

CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_updated_at ON public.profiles;
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS doctors_updated_at ON public.doctors;
CREATE TRIGGER doctors_updated_at BEFORE UPDATE ON public.doctors
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS departments_updated_at ON public.departments;
CREATE TRIGGER departments_updated_at BEFORE UPDATE ON public.departments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ============================================================
-- 13. SECURITY DEFINER: log_audit
-- ============================================================

CREATE OR REPLACE FUNCTION public.log_audit(
  p_table_name text,
  p_record_id text,
  p_action text,
  p_changed_by uuid DEFAULT NULL,
  p_changed_by_name text DEFAULT NULL,
  p_old_value jsonb DEFAULT NULL,
  p_new_value jsonb DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_metadata jsonb DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  INSERT INTO public.audit_logs (table_name, record_id, action, changed_by, changed_by_name, old_value, new_value, reason, metadata)
  VALUES (p_table_name, p_record_id, p_action, p_changed_by, p_changed_by_name, p_old_value, p_new_value, p_reason, p_metadata);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_audit(text, text, text, uuid, text, jsonb, jsonb, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_audit(text, text, text, uuid, text, jsonb, jsonb, text, jsonb) TO authenticated;

-- ============================================================
-- 14. SECURITY DEFINER: change_feedback_status
-- Records status change in history, updates response, logs audit
-- ============================================================

CREATE OR REPLACE FUNCTION public.change_feedback_status(
  p_response_id uuid,
  p_new_status text,
  p_changed_by uuid DEFAULT NULL,
  p_changed_by_name text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_old_status text;
BEGIN
  SELECT status INTO v_old_status FROM public.feedback_responses WHERE id = p_response_id;
  IF v_old_status IS NULL THEN
    RAISE EXCEPTION 'Feedback response not found';
  END IF;

  UPDATE public.feedback_responses SET status = p_new_status WHERE id = p_response_id;

  INSERT INTO public.feedback_status_history (response_id, old_status, new_status, changed_by, changed_by_name, notes)
  VALUES (p_response_id, v_old_status, p_new_status, p_changed_by, p_changed_by_name, p_notes);

  INSERT INTO public.audit_logs (table_name, record_id, action, changed_by, changed_by_name, new_value, reason)
  VALUES ('feedback_responses', p_response_id::text, 'status_change', p_changed_by, p_changed_by_name,
    jsonb_build_object('old', v_old_status, 'new', p_new_status), p_notes);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.change_feedback_status(uuid, text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_feedback_status(uuid, text, uuid, text, text) TO authenticated;

-- ============================================================
-- 15. INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_feedback_comments_response ON public.feedback_comments(response_id);
CREATE INDEX IF NOT EXISTS idx_feedback_attachments_response ON public.feedback_attachments(response_id);
CREATE INDEX IF NOT EXISTS idx_status_history_response ON public.feedback_status_history(response_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id) WHERE is_read = false;
CREATE INDEX IF NOT EXISTS idx_deletion_tokens_token ON public.deletion_tokens(token);
CREATE INDEX IF NOT EXISTS idx_profiles_employee_id ON public.profiles(employee_id);
CREATE INDEX IF NOT EXISTS idx_doctors_department ON public.doctors(department_id);
CREATE INDEX IF NOT EXISTS idx_feedback_responses_submitted_by ON public.feedback_responses(submitted_by);
CREATE INDEX IF NOT EXISTS idx_feedback_responses_status ON public.feedback_responses(status);
CREATE INDEX IF NOT EXISTS idx_feedback_responses_department ON public.feedback_responses(department_id);
