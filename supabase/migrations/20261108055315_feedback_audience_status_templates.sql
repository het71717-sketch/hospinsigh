/*
# Audience-aware feedback forms: audience, status, templates, extended question types

1. Modified tables
- feedback_forms: adds audience_type (PATIENT / STAFF), template_type, status (draft / published / archived). Existing rows are backfilled from form_category and is_draft so historical forms keep working.
- feedback_questions: question type check extended with long_text, dropdown, date, department, designation, section (heading). Adds description_en for section descriptions and help text.
- feedback_responses: adds audience_type, backfilled to STAFF for existing staff responses.

2. Security
- feedback_forms and feedback_questions SELECT for signed-in users is narrowed: patient-audience forms are readable by active users (kiosk), staff-audience forms only by administrators. Staff forms are served to the kiosk through the backend staff-feedback function after password verification.

3. Notes
- No rows are deleted or renamed. Existing form_category and form_type values are kept and kept in sync by the application.
*/

ALTER TABLE feedback_forms ADD COLUMN IF NOT EXISTS audience_type text;
ALTER TABLE feedback_forms ADD COLUMN IF NOT EXISTS template_type text;
ALTER TABLE feedback_forms ADD COLUMN IF NOT EXISTS status text;

UPDATE feedback_forms
SET audience_type = CASE WHEN form_category = 'staff' THEN 'STAFF' ELSE 'PATIENT' END
WHERE audience_type IS NULL;

UPDATE feedback_forms
SET status = CASE WHEN is_draft THEN 'draft' ELSE 'published' END
WHERE status IS NULL;

ALTER TABLE feedback_forms ALTER COLUMN audience_type SET NOT NULL;
ALTER TABLE feedback_forms ALTER COLUMN audience_type SET DEFAULT 'PATIENT';
ALTER TABLE feedback_forms ALTER COLUMN status SET NOT NULL;
ALTER TABLE feedback_forms ALTER COLUMN status SET DEFAULT 'draft';

ALTER TABLE feedback_forms DROP CONSTRAINT IF EXISTS feedback_forms_audience_type_check;
ALTER TABLE feedback_forms ADD CONSTRAINT feedback_forms_audience_type_check CHECK (audience_type IN ('PATIENT', 'STAFF'));
ALTER TABLE feedback_forms DROP CONSTRAINT IF EXISTS feedback_forms_status_check;
ALTER TABLE feedback_forms ADD CONSTRAINT feedback_forms_status_check CHECK (status IN ('draft', 'published', 'archived'));

CREATE INDEX IF NOT EXISTS feedback_forms_audience_status_idx ON feedback_forms (audience_type, status);

ALTER TABLE feedback_questions ADD COLUMN IF NOT EXISTS description_en text;

ALTER TABLE feedback_questions DROP CONSTRAINT IF EXISTS feedback_questions_type_check;
ALTER TABLE feedback_questions ADD CONSTRAINT feedback_questions_type_check CHECK (type IN (
  'rating', 'star', 'smiley', 'yn', 'single', 'multi', 'text', 'scale', 'four_level',
  'long_text', 'dropdown', 'date', 'department', 'designation', 'section'
));

CREATE INDEX IF NOT EXISTS feedback_questions_form_order_idx ON feedback_questions (form_id, order_index);
CREATE INDEX IF NOT EXISTS feedback_questions_conditional_idx ON feedback_questions (conditional_on_question_id);

ALTER TABLE feedback_responses ADD COLUMN IF NOT EXISTS audience_type text;
UPDATE feedback_responses SET audience_type = CASE WHEN visit_category = 'STAFF' THEN 'STAFF' ELSE 'PATIENT' END WHERE audience_type IS NULL;
ALTER TABLE feedback_responses ALTER COLUMN audience_type SET NOT NULL;
ALTER TABLE feedback_responses ALTER COLUMN audience_type SET DEFAULT 'PATIENT';
ALTER TABLE feedback_responses DROP CONSTRAINT IF EXISTS feedback_responses_audience_type_check;
ALTER TABLE feedback_responses ADD CONSTRAINT feedback_responses_audience_type_check CHECK (audience_type IN ('PATIENT', 'STAFF'));

DROP POLICY IF EXISTS "feedback_forms_read_authenticated" ON feedback_forms;
CREATE POLICY "feedback_forms_read_patient_or_admin" ON feedback_forms FOR SELECT
TO authenticated
USING ((audience_type = 'PATIENT' AND is_active_user()) OR is_admin());

DROP POLICY IF EXISTS "feedback_questions_read_authenticated" ON feedback_questions;
CREATE POLICY "feedback_questions_read_patient_or_admin" ON feedback_questions FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM feedback_forms f
    WHERE f.id = feedback_questions.form_id
      AND ((f.audience_type = 'PATIENT' AND is_active_user()) OR is_admin())
  )
);
