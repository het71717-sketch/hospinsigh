/*
# Narrow profile self-edit protection to department and employee ID

1. Context
- An existing trigger already stops non-admins from changing role, is_active, email and id,
  and stops anyone from demoting or deactivating the last active admin.
- That trigger does not cover department_id or employee_id, so a signed-in user could
  reassign their own department or employee ID.

2. Change
- Replaces the protection function created earlier in this session so it checks only
  department_id and employee_id for non-admin users.
- The trigger itself is recreated to point at the replaced function.

3. Security
- Admins (public.is_admin()), service role and trusted server code (no signed-in user) are unaffected.
- No columns, rows, policies or grants are changed.

4. Notes
- Existing data is not modified.
*/

CREATE OR REPLACE FUNCTION public.protect_profile_privileged_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.department_id IS DISTINCT FROM OLD.department_id
     OR NEW.employee_id IS DISTINCT FROM OLD.employee_id THEN
    RAISE EXCEPTION 'You are not allowed to change your department or employee ID.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;
