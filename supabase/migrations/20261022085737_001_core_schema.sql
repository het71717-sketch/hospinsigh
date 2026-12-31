
/*
# Avron Insights — Core Schema

## Overview
Creates the complete database schema for the Avron Insights hospital patient feedback platform.

## New Tables

### 1. profiles
Stores admin/MD user profiles linked to Supabase Auth.
- id: references auth.users
- email, full_name, role (md | admin), is_active
- department_id: optional department assignment for admins

### 2. departments
Hospital departments list.
- id, name, name_hi (Hindi), name_gu (Gujarati), code, is_active

### 3. doctors
Doctor directory.
- id, name, department_id, specialization, is_active

### 4. feedback_forms
Form definitions with versioning.
- id, title, description, is_active, is_draft, version
- active_version_id references the published snapshot

### 5. feedback_form_versions
Immutable published snapshots of a form (questions are snapshotted on publish).
- id, form_id, version_number, published_at, published_by, snapshot (JSONB)

### 6. feedback_questions
Question definitions with multilingual support.
- id, form_id, order_index, type (rating|star|smiley|yn|single|multi|text|scale)
- required, conditional_on_question_id, conditional_on_value
- text_en, text_hi, text_gu
- options_en, options_hi, options_gu (JSONB arrays for choice questions)
- section, is_active

### 7. feedback_responses
One row per submitted patient feedback session.
- id, form_id, form_version_id, patient_id, patient_name
- doctor_id, doctor_name_raw, department_id, department_name_raw
- visit_type, visit_date, submitted_at, language
- overall_rating, recommendation_score
- status (pending|reviewed|resolved|flagged)
- has_voice_note, session_id

### 8. feedback_answers
Individual answers linked to a response and question snapshot.
- id, response_id, question_id, question_snapshot (JSONB)
- answer_value (text), answer_values (JSONB for multi), rating_value (int)
- is_na

### 9. voice_notes
Private audio metadata.
- id, response_id, storage_path, duration_seconds
- transcription, transcription_language, reviewed_at, reviewed_by, is_deleted

### 10. complaints
Complaint/follow-up tracking.
- id, response_id, description, status (open|assigned|resolved|closed)
- assigned_to, resolved_at, notes, priority

### 11. audit_logs
Immutable record of all administrative changes.
- id, table_name, record_id, action, old_value, new_value
- changed_by, changed_at, reason, ip_address

## Security
- RLS enabled on all tables
- Patients use anon role for inserting responses/answers
- Admin/MD use authenticated role
- Profiles are owner-scoped
- Audit logs are insert-only (no update/delete)
*/

-- ============================================================
-- DEPARTMENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  name_hi text,
  name_gu text,
  code text UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE departments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_departments" ON departments;
CREATE POLICY "public_read_departments" ON departments FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_departments" ON departments;
CREATE POLICY "admin_insert_departments" ON departments FOR INSERT
TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "admin_update_departments" ON departments;
CREATE POLICY "admin_update_departments" ON departments FOR UPDATE
TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "admin_delete_departments" ON departments;
CREATE POLICY "admin_delete_departments" ON departments FOR DELETE
TO authenticated USING (true);

-- ============================================================
-- DOCTORS
-- ============================================================
CREATE TABLE IF NOT EXISTS doctors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  department_id uuid REFERENCES departments(id) ON DELETE SET NULL,
  specialization text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE doctors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_doctors" ON doctors;
CREATE POLICY "public_read_doctors" ON doctors FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_doctors" ON doctors;
CREATE POLICY "admin_insert_doctors" ON doctors FOR INSERT
TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "admin_update_doctors" ON doctors;
CREATE POLICY "admin_update_doctors" ON doctors FOR UPDATE
TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "admin_delete_doctors" ON doctors;
CREATE POLICY "admin_delete_doctors" ON doctors FOR DELETE
TO authenticated USING (true);

-- ============================================================
-- PROFILES (admin / MD users)
-- ============================================================
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text UNIQUE NOT NULL,
  full_name text NOT NULL,
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('md', 'admin')),
  department_id uuid REFERENCES departments(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_own" ON profiles;
CREATE POLICY "profiles_select_own" ON profiles FOR SELECT
TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON profiles;
CREATE POLICY "profiles_insert_own" ON profiles FOR INSERT
TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON profiles;
CREATE POLICY "profiles_update_own" ON profiles FOR UPDATE
TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- MD can read all profiles
DROP POLICY IF EXISTS "md_read_all_profiles" ON profiles;
CREATE POLICY "md_read_all_profiles" ON profiles FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'md')
);

-- ============================================================
-- FEEDBACK FORMS
-- ============================================================
CREATE TABLE IF NOT EXISTS feedback_forms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT false,
  is_draft boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  active_version_id uuid,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE feedback_forms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_active_forms" ON feedback_forms;
CREATE POLICY "public_read_active_forms" ON feedback_forms FOR SELECT
TO anon, authenticated USING (is_active = true OR auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "admin_insert_forms" ON feedback_forms;
CREATE POLICY "admin_insert_forms" ON feedback_forms FOR INSERT
TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "admin_update_forms" ON feedback_forms;
CREATE POLICY "admin_update_forms" ON feedback_forms FOR UPDATE
TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "admin_delete_forms" ON feedback_forms;
CREATE POLICY "admin_delete_forms" ON feedback_forms FOR DELETE
TO authenticated USING (true);

-- ============================================================
-- FEEDBACK FORM VERSIONS (immutable snapshots)
-- ============================================================
CREATE TABLE IF NOT EXISTS feedback_form_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id uuid NOT NULL REFERENCES feedback_forms(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  published_at timestamptz DEFAULT now(),
  published_by uuid REFERENCES auth.users(id),
  snapshot jsonb NOT NULL,
  UNIQUE(form_id, version_number)
);

ALTER TABLE feedback_form_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_form_versions" ON feedback_form_versions;
CREATE POLICY "public_read_form_versions" ON feedback_form_versions FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_form_versions" ON feedback_form_versions;
CREATE POLICY "admin_insert_form_versions" ON feedback_form_versions FOR INSERT
TO authenticated WITH CHECK (true);

-- ============================================================
-- FEEDBACK QUESTIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS feedback_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id uuid NOT NULL REFERENCES feedback_forms(id) ON DELETE CASCADE,
  order_index integer NOT NULL DEFAULT 0,
  type text NOT NULL DEFAULT 'rating' CHECK (type IN ('rating','star','smiley','yn','single','multi','text','scale')),
  required boolean NOT NULL DEFAULT true,
  conditional_on_question_id uuid REFERENCES feedback_questions(id) ON DELETE SET NULL,
  conditional_on_value text,
  text_en text NOT NULL,
  text_hi text,
  text_gu text,
  options_en jsonb,
  options_hi jsonb,
  options_gu jsonb,
  section text,
  section_hi text,
  section_gu text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_feedback_questions_form_id ON feedback_questions(form_id);

ALTER TABLE feedback_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_questions" ON feedback_questions;
CREATE POLICY "public_read_questions" ON feedback_questions FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_questions" ON feedback_questions;
CREATE POLICY "admin_insert_questions" ON feedback_questions FOR INSERT
TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "admin_update_questions" ON feedback_questions;
CREATE POLICY "admin_update_questions" ON feedback_questions FOR UPDATE
TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "admin_delete_questions" ON feedback_questions;
CREATE POLICY "admin_delete_questions" ON feedback_questions FOR DELETE
TO authenticated USING (true);

-- ============================================================
-- FEEDBACK RESPONSES
-- ============================================================
CREATE TABLE IF NOT EXISTS feedback_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id uuid REFERENCES feedback_forms(id),
  form_version_id uuid REFERENCES feedback_form_versions(id),
  patient_id text NOT NULL,
  patient_name text NOT NULL,
  doctor_id uuid REFERENCES doctors(id) ON DELETE SET NULL,
  doctor_name_raw text,
  department_id uuid REFERENCES departments(id) ON DELETE SET NULL,
  department_name_raw text,
  visit_type text NOT NULL DEFAULT 'OPD',
  visit_date date NOT NULL,
  submitted_at timestamptz DEFAULT now(),
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi', 'gu')),
  overall_rating integer CHECK (overall_rating BETWEEN 1 AND 5),
  recommendation_score integer CHECK (recommendation_score BETWEEN 0 AND 10),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewed','resolved','flagged')),
  has_voice_note boolean NOT NULL DEFAULT false,
  session_id text,
  ip_address text,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_feedback_responses_submitted_at ON feedback_responses(submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_responses_department_id ON feedback_responses(department_id);
CREATE INDEX IF NOT EXISTS idx_feedback_responses_doctor_id ON feedback_responses(doctor_id);
CREATE INDEX IF NOT EXISTS idx_feedback_responses_status ON feedback_responses(status);

ALTER TABLE feedback_responses ENABLE ROW LEVEL SECURITY;

-- Patients (anon) can insert but not read others' responses
DROP POLICY IF EXISTS "anon_insert_responses" ON feedback_responses;
CREATE POLICY "anon_insert_responses" ON feedback_responses FOR INSERT
TO anon, authenticated WITH CHECK (true);

-- Authenticated staff can read all responses
DROP POLICY IF EXISTS "auth_read_responses" ON feedback_responses;
CREATE POLICY "auth_read_responses" ON feedback_responses FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "auth_update_responses" ON feedback_responses;
CREATE POLICY "auth_update_responses" ON feedback_responses FOR UPDATE
TO authenticated USING (true) WITH CHECK (true);

-- ============================================================
-- FEEDBACK ANSWERS
-- ============================================================
CREATE TABLE IF NOT EXISTS feedback_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  response_id uuid NOT NULL REFERENCES feedback_responses(id) ON DELETE CASCADE,
  question_id uuid REFERENCES feedback_questions(id) ON DELETE SET NULL,
  question_snapshot jsonb NOT NULL,
  answer_value text,
  answer_values jsonb,
  rating_value integer,
  is_na boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_feedback_answers_response_id ON feedback_answers(response_id);
CREATE INDEX IF NOT EXISTS idx_feedback_answers_question_id ON feedback_answers(question_id);

ALTER TABLE feedback_answers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_insert_answers" ON feedback_answers;
CREATE POLICY "anon_insert_answers" ON feedback_answers FOR INSERT
TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "auth_read_answers" ON feedback_answers;
CREATE POLICY "auth_read_answers" ON feedback_answers FOR SELECT
TO authenticated USING (true);

-- ============================================================
-- VOICE NOTES
-- ============================================================
CREATE TABLE IF NOT EXISTS voice_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  response_id uuid NOT NULL REFERENCES feedback_responses(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  duration_seconds integer,
  transcription text,
  transcription_language text,
  consent_given boolean NOT NULL DEFAULT true,
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id),
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE voice_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_insert_voice_notes" ON voice_notes;
CREATE POLICY "anon_insert_voice_notes" ON voice_notes FOR INSERT
TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "auth_read_voice_notes" ON voice_notes;
CREATE POLICY "auth_read_voice_notes" ON voice_notes FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "auth_update_voice_notes" ON voice_notes;
CREATE POLICY "auth_update_voice_notes" ON voice_notes FOR UPDATE
TO authenticated USING (true) WITH CHECK (true);

-- ============================================================
-- COMPLAINTS
-- ============================================================
CREATE TABLE IF NOT EXISTS complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  response_id uuid NOT NULL REFERENCES feedback_responses(id) ON DELETE CASCADE,
  description text NOT NULL,
  category text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','assigned','in_progress','resolved','closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  resolution_notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
CREATE INDEX IF NOT EXISTS idx_complaints_response_id ON complaints(response_id);

ALTER TABLE complaints ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_read_complaints" ON complaints;
CREATE POLICY "auth_read_complaints" ON complaints FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "auth_insert_complaints" ON complaints;
CREATE POLICY "auth_insert_complaints" ON complaints FOR INSERT
TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "auth_update_complaints" ON complaints;
CREATE POLICY "auth_update_complaints" ON complaints FOR UPDATE
TO authenticated USING (true) WITH CHECK (true);

-- ============================================================
-- AUDIT LOGS (insert-only)
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name text NOT NULL,
  record_id text,
  action text NOT NULL CHECK (action IN ('insert','update','delete','export','print','login','publish_form')),
  old_value jsonb,
  new_value jsonb,
  changed_by uuid REFERENCES auth.users(id),
  changed_by_name text,
  changed_at timestamptz DEFAULT now(),
  reason text,
  metadata jsonb
);

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_read_audit_logs" ON audit_logs;
CREATE POLICY "auth_read_audit_logs" ON audit_logs FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "auth_insert_audit_logs" ON audit_logs;
CREATE POLICY "auth_insert_audit_logs" ON audit_logs FOR INSERT
TO authenticated WITH CHECK (true);
-- No UPDATE or DELETE on audit logs — immutable
