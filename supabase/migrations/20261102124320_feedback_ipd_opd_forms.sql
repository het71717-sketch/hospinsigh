/*
# Separate IPD and OPD feedback forms

1. Changes
- `feedback_forms.form_type` (OPD or IPD). Existing "OPD Patient Feedback" form is marked OPD.
- Only one form per type is allowed (unique index on form_type).
- A new IPD form row is created (empty question list, active) if none exists.
- `feedback_questions.is_complaint` flags questions whose answers feed complaint handling.
- `feedback_questions.type` also accepts `four_level` (Excellent / Good / Average / Poor).

2. Security
- No RLS or grant changes. Existing policies on these tables continue to apply.

3. Notes
- No columns or rows are dropped or rewritten. Existing answers keep their question_snapshot.
*/

ALTER TABLE feedback_forms ADD COLUMN IF NOT EXISTS form_type text NOT NULL DEFAULT 'OPD';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'feedback_forms_form_type_check'
  ) THEN
    ALTER TABLE feedback_forms ADD CONSTRAINT feedback_forms_form_type_check CHECK (form_type IN ('OPD', 'IPD'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS feedback_forms_one_per_type ON feedback_forms (form_type);

ALTER TABLE feedback_questions ADD COLUMN IF NOT EXISTS is_complaint boolean NOT NULL DEFAULT false;

ALTER TABLE feedback_questions DROP CONSTRAINT IF EXISTS feedback_questions_type_check;
ALTER TABLE feedback_questions ADD CONSTRAINT feedback_questions_type_check
  CHECK (type = ANY (ARRAY['rating'::text, 'star'::text, 'smiley'::text, 'yn'::text, 'single'::text, 'multi'::text, 'text'::text, 'scale'::text, 'four_level'::text]));

INSERT INTO feedback_forms (title, description, is_active, is_draft, version, form_type)
SELECT 'IPD Patient Feedback', 'Inpatient feedback form', true, false, 1, 'IPD'
WHERE NOT EXISTS (SELECT 1 FROM feedback_forms WHERE form_type = 'IPD');
