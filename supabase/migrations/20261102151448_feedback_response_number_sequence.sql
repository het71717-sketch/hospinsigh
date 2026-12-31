/*
# Add sequential human-readable feedback numbers (FB-000001 ...)

1. New column
- feedback_responses.response_number (text): human-readable number such as FB-000001.
- Generated automatically by the database from a dedicated sequence (feedback_response_number_seq). The frontend never supplies it.

2. Existing records
- Existing feedback responses are numbered in creation order (created_at, then id) so each record gets a stable number.
- The sequence is advanced past the highest existing number so new submissions continue the series.
- No existing UUID identifiers, foreign keys or answers are changed.

3. Uniqueness and concurrency
- A UNIQUE index enforces one number per response.
- nextval() is atomic, so simultaneous submissions receive different numbers. Numbers are never reused after a deletion.

4. Security
- No new tables, policies or grants. The column is covered by the existing feedback_responses access rules.
*/

CREATE SEQUENCE IF NOT EXISTS public.feedback_response_number_seq AS bigint START WITH 1 MINVALUE 1;

ALTER TABLE public.feedback_responses ADD COLUMN IF NOT EXISTS response_number text;

UPDATE public.feedback_responses r
SET response_number = 'FB-' || lpad(n.rn::text, 6, '0')
FROM (
  SELECT id, row_number() OVER (ORDER BY created_at, id) AS rn
  FROM public.feedback_responses
  WHERE response_number IS NULL
) n
WHERE r.id = n.id;

DO $$
DECLARE
  v_max bigint;
BEGIN
  SELECT COALESCE(MAX(substring(response_number FROM 4)::bigint), 0) INTO v_max
  FROM public.feedback_responses
  WHERE response_number ~ '^FB-[0-9]+$';
  IF v_max > 0 THEN
    PERFORM setval('public.feedback_response_number_seq', v_max, true);
  END IF;
END $$;

ALTER TABLE public.feedback_responses
  ALTER COLUMN response_number SET DEFAULT ('FB-' || lpad(nextval('public.feedback_response_number_seq')::text, 6, '0'));

ALTER TABLE public.feedback_responses ALTER COLUMN response_number SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS feedback_responses_response_number_key ON public.feedback_responses (response_number);
