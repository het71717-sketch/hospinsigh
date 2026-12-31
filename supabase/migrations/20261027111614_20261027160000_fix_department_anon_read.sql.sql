/*
# Fix: Allow anon role to read active departments for registration

## Root Cause
The staff/admin registration form on /login runs BEFORE the user is
authenticated. It uses the Supabase anon key to fetch departments for the
dropdown. The departments table has RLS enabled with only a `TO authenticated`
SELECT policy (`departments_read_authenticated`). The anon role has no SELECT
policy, so the query returns zero rows — the dropdown shows "No active
departments configured" even though 10 active departments exist.

## Fix
Add a SELECT policy for the anon role that allows reading only active
departments. Department names, codes, and localized names are public hospital
information — not sensitive patient data — so exposing them to unauthenticated
users is safe and necessary for the registration workflow.

## Security
- anon can only SELECT (no INSERT/UPDATE/DELETE)
- Only active departments are visible to anon
- Admin write policies are unchanged
- No other tables are affected
*/

DROP POLICY IF EXISTS "departments_read_anon_active" ON departments;
CREATE POLICY "departments_read_anon_active"
  ON departments FOR SELECT
  TO anon
  USING (is_active = true);
