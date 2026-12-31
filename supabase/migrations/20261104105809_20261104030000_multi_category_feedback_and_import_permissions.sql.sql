/*
# Multi-Category Feedback Management & Import Permissions

## Overview
This migration transforms Avron Insights from a two-form (IPD/OPD only) system into a
multi-category feedback platform supporting both Patient and Staff feedback forms. It also
adds granular Excel import permissions and import history tracking.

## 1. Feedback Forms — Multi-Category Support

### Modified table: feedback_forms
- Drops the unique index `feedback_forms_one_per_type` that restricted one form per type.
- Adds `form_category` column (text, NOT NULL, DEFAULT 'patient'): 'patient' or 'staff'.
- Adds `category_label` column (text, nullable): custom category name (e.g. "Staff Quality Control").
- Updates the `form_type` CHECK constraint to allow any text value (no longer limited to OPD/IPD),
  so custom categories can be created. The existing OPD/IPD forms retain their values.
- Adds `is_anonymous` column (boolean, DEFAULT false): enables anonymous staff feedback.
- Adds `sort_order` column (integer, DEFAULT 0): for ordering forms in the UI.

### New seed data
Creates three default staff feedback forms (all active, form_category='staff'):
- Staff Quality Control
- Employee Feedback
- Staff Experience Feedback

Each gets a single smiley question as a starting point.

## 2. Import Permissions

### New table: user_import_permissions
Per-user granular import permissions. Each row links to a profile and grants one of:
- view_import
- import_patient_excel
- import_staff_excel
- download_template
- preview_records
- confirm_import
- update_existing
- view_import_history
- export_excel_reports

Admins implicitly have all permissions (checked in app code, not stored here).

### Modified table: import_batches
- Adds `import_type` column (text, DEFAULT 'patient'): 'patient' or 'staff'.
- Adds `updated_records` column (integer, DEFAULT 0): count of existing records updated.
- Adds `error_details` column (jsonb, nullable): summary of row-level errors.

### New table: import_row_errors
Stores per-row errors from import operations for the Import History page.
- import_batch_id (uuid, FK to import_batches)
- row_number (integer)
- uhid (text, nullable)
- visit_number (text, nullable)
- error_message (text)
- row_data (jsonb, nullable): the rejected row data for debugging

## 3. Feedback Responses — Staff Feedback Support

### Modified table: feedback_responses
- Adds `employee_name` column (text, nullable): for staff feedback — the employee being evaluated.
- Adds `employee_id_ref` column (uuid, nullable): FK to profiles for the evaluated employee.
- Adds `is_anonymous_response` column (boolean, DEFAULT false): marks anonymous staff feedback.
- Adds `submitter_department_id` column (uuid, nullable): department of the submitting staff member.

## 4. Security
- RLS enabled on `user_import_permissions`, `import_row_errors`.
- Policies: users can read their own import permissions; admins can read all.
- Admins can CRUD all import permission rows; users can only read their own.
- Grants: authenticated gets SELECT/INSERT on user_import_permissions (INSERT is admin-only via RLS).
- Grants: authenticated gets SELECT on import_row_errors (admin-only via RLS for full history).
- Indexes on foreign keys and frequently-queried columns.

## 5. Idempotency
All statements use IF NOT EXISTS / DROP IF EXISTS and are safe to re-run.
No existing data is deleted or modified.
*/

-- 1. Feedback Forms — multi-category support
DROP INDEX IF EXISTS feedback_forms_one_per_type;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='feedback_forms' AND column_name='form_category') THEN
    ALTER TABLE feedback_forms ADD COLUMN form_category text NOT NULL DEFAULT 'patient';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='feedback_forms' AND column_name='category_label') THEN
    ALTER TABLE feedback_forms ADD COLUMN category_label text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='feedback_forms' AND column_name='is_anonymous') THEN
    ALTER TABLE feedback_forms ADD COLUMN is_anonymous boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='feedback_forms' AND column_name='sort_order') THEN
    ALTER TABLE feedback_forms ADD COLUMN sort_order integer NOT NULL DEFAULT 0;
  END IF;
END $$;

-- Set form_category on existing forms based on form_type
UPDATE feedback_forms SET form_category = 'patient' WHERE form_type IN ('OPD', 'IPD') AND form_category IS NULL;

-- Drop the old CHECK constraint on form_type and replace with a broader one
ALTER TABLE feedback_forms DROP CONSTRAINT IF EXISTS feedback_forms_form_type_check;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feedback_forms_form_type_not_empty') THEN
    ALTER TABLE feedback_forms ADD CONSTRAINT feedback_forms_form_type_not_empty CHECK (form_type IS NOT NULL AND length(trim(form_type)) > 0);
  END IF;
END $$;

-- 2. Seed default staff feedback forms
INSERT INTO feedback_forms (id, title, form_type, form_category, category_label, is_active, is_draft, version, sort_order)
SELECT 'a0000000-0000-0000-0000-000000000001', 'Staff Quality Control', 'staff_qc', 'staff', 'Staff Quality Control', true, false, 1, 10
WHERE NOT EXISTS (SELECT 1 FROM feedback_forms WHERE id = 'a0000000-0000-0000-0000-000000000001');

INSERT INTO feedback_forms (id, title, form_type, form_category, category_label, is_active, is_draft, version, sort_order)
SELECT 'a0000000-0000-0000-0000-000000000002', 'Employee Feedback', 'employee', 'staff', 'Employee Feedback', true, false, 1, 11
WHERE NOT EXISTS (SELECT 1 FROM feedback_forms WHERE id = 'a0000000-0000-0000-0000-000000000002');

INSERT INTO feedback_forms (id, title, form_type, form_category, category_label, is_active, is_draft, version, sort_order)
SELECT 'a0000000-0000-0000-0000-000000000003', 'Staff Experience Feedback', 'staff_experience', 'staff', 'Staff Experience', true, false, 1, 12
WHERE NOT EXISTS (SELECT 1 FROM feedback_forms WHERE id = 'a0000000-0000-0000-0000-000000000003');

-- Seed one starter question for each staff form
INSERT INTO feedback_questions (id, form_id, order_index, type, required, text_en, is_active)
SELECT 'b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 1, 'smiley', true, 'How would you rate the quality control process?', true
WHERE NOT EXISTS (SELECT 1 FROM feedback_questions WHERE id = 'b0000000-0000-0000-0000-000000000001');

INSERT INTO feedback_questions (id, form_id, order_index, type, required, text_en, is_active)
SELECT 'b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002', 1, 'smiley', true, 'How would you rate your overall experience with this employee?', true
WHERE NOT EXISTS (SELECT 1 FROM feedback_questions WHERE id = 'b0000000-0000-0000-0000-000000000002');

INSERT INTO feedback_questions (id, form_id, order_index, type, required, text_en, is_active)
SELECT 'b0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000003', 1, 'smiley', true, 'How would you rate your overall staff experience?', true
WHERE NOT EXISTS (SELECT 1 FROM feedback_questions WHERE id = 'b0000000-0000-0000-0000-000000000003');

-- 3. Import permissions table
CREATE TABLE IF NOT EXISTS user_import_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  permission text NOT NULL,
  granted_by uuid REFERENCES profiles(id),
  created_at timestamptz DEFAULT now(),
  UNIQUE(user_id, permission)
);

ALTER TABLE user_import_permissions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_user_import_permissions_user ON user_import_permissions(user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON user_import_permissions TO authenticated;

DROP POLICY IF EXISTS "users_read_own_import_perms" ON user_import_permissions;
CREATE POLICY "users_read_own_import_perms" ON user_import_permissions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

DROP POLICY IF EXISTS "admins_insert_import_perms" ON user_import_permissions;
CREATE POLICY "admins_insert_import_perms" ON user_import_permissions
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

DROP POLICY IF EXISTS "admins_update_import_perms" ON user_import_permissions;
CREATE POLICY "admins_update_import_perms" ON user_import_permissions
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

DROP POLICY IF EXISTS "admins_delete_import_perms" ON user_import_permissions;
CREATE POLICY "admins_delete_import_perms" ON user_import_permissions
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

-- 4. Import batches — additional columns
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='import_batches' AND column_name='import_type') THEN
    ALTER TABLE import_batches ADD COLUMN import_type text NOT NULL DEFAULT 'patient';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='import_batches' AND column_name='updated_records') THEN
    ALTER TABLE import_batches ADD COLUMN updated_records integer NOT NULL DEFAULT 0;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='import_batches' AND column_name='error_details') THEN
    ALTER TABLE import_batches ADD COLUMN error_details jsonb;
  END IF;
END $$;

-- 5. Import row errors table
CREATE TABLE IF NOT EXISTS import_row_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_batch_id uuid NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  row_number integer NOT NULL,
  uhid text,
  visit_number text,
  error_message text NOT NULL,
  row_data jsonb,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE import_row_errors ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_import_row_errors_batch ON import_row_errors(import_batch_id);

GRANT SELECT ON import_row_errors TO authenticated;

DROP POLICY IF EXISTS "admins_read_import_row_errors" ON import_row_errors;
CREATE POLICY "admins_read_import_row_errors" ON import_row_errors
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'));

-- 6. Feedback responses — staff feedback support
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='feedback_responses' AND column_name='employee_name') THEN
    ALTER TABLE feedback_responses ADD COLUMN employee_name text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='feedback_responses' AND column_name='employee_id_ref') THEN
    ALTER TABLE feedback_responses ADD COLUMN employee_id_ref uuid REFERENCES profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='feedback_responses' AND column_name='is_anonymous_response') THEN
    ALTER TABLE feedback_responses ADD COLUMN is_anonymous_response boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='feedback_responses' AND column_name='submitter_department_id') THEN
    ALTER TABLE feedback_responses ADD COLUMN submitter_department_id uuid REFERENCES departments(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Index for filtering by form_category (via join to feedback_forms)
CREATE INDEX IF NOT EXISTS idx_feedback_responses_form_id ON feedback_responses(form_id);
CREATE INDEX IF NOT EXISTS idx_feedback_responses_visit_category ON feedback_responses(visit_category);
CREATE INDEX IF NOT EXISTS idx_feedback_responses_submitted_at ON feedback_responses(submitted_at);
CREATE INDEX IF NOT EXISTS idx_feedback_responses_patient_visit_id ON feedback_responses(patient_visit_id);
CREATE INDEX IF NOT EXISTS idx_import_batches_created_by ON import_batches(created_by);
CREATE INDEX IF NOT EXISTS idx_import_batches_import_type ON import_batches(import_type);
