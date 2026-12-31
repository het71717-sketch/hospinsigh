/*
# Make feedback submissions safely retryable

1. Purpose
- Prevent a browser retry from creating a second feedback response for the same tablet session.
- Keep the existing response data and all existing columns unchanged.

2. Modified tables
- `feedback_responses`
- Adds a partial unique index on `session_id` only when it is present.
- Existing rows with a null session ID remain valid and are not changed.

3. Security
- No RLS policies are widened or disabled.
- The index supports the server-side submission route's duplicate protection.

4. Compatibility notes
- This change is additive and preserves all historical feedback records.
- The application continues to support older records that have no session ID.
*/

CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_responses_session_id_unique
  ON public.feedback_responses (session_id)
  WHERE session_id IS NOT NULL;
