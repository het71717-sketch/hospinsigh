/*
# Add OPD / Inpatient visit category fields to feedback_responses

1. New columns
- visit_category: 'OPD' or 'INPATIENT', defaults to 'OPD'
- visit_from_date: start of visit period (DATE, nullable)
- visit_to_date: end of visit period or discharge date (DATE, nullable)
- currently_admitted: true when IPD patient is still admitted (no discharge date needed)

2. Backward compatibility
- visit_date column is preserved; historical records remain unchanged
- visit_from_date is back-filled from visit_date for existing rows
*/

ALTER TABLE feedback_responses
  ADD COLUMN IF NOT EXISTS visit_category TEXT NOT NULL DEFAULT 'OPD',
  ADD COLUMN IF NOT EXISTS visit_from_date DATE,
  ADD COLUMN IF NOT EXISTS visit_to_date DATE,
  ADD COLUMN IF NOT EXISTS currently_admitted BOOLEAN NOT NULL DEFAULT false;

-- Back-fill visit_from_date from existing date column
UPDATE feedback_responses
SET visit_from_date = visit_date
WHERE visit_from_date IS NULL AND visit_date IS NOT NULL;

-- Constraint on visit_category values
ALTER TABLE feedback_responses
  DROP CONSTRAINT IF EXISTS feedback_responses_visit_category_check;

ALTER TABLE feedback_responses
  ADD CONSTRAINT feedback_responses_visit_category_check
  CHECK (visit_category IN ('OPD', 'INPATIENT'));
