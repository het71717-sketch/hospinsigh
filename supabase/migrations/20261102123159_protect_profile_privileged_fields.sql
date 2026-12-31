/*
# Protect privileged profile fields from self-edits

1. Problem
- The "update own profile" policy lets any signed-in user change any column on their own profile row,
  including role, is_active and department_id. That allows privilege escalation.

2. Change
- Adds a BEFORE UPDATE trigger on profiles.
- Non-admin users editing their own row may only change full_name, phone and designation.
  Attempts to change id, email, role, is_active, department_id or employee_id are rejected.
- Admins (public.is_admin()) and trusted server code (no signed-in user, e.g. service role) are unaffected.

3. Security
- No table, column or policy is removed. Existing RLS policies still decide which rows can be touched.
- The function runs with an empty search_path and fully qualified names.

4. Notes
- Existing data is not modified by this migration.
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

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.is_active IS DISTINCT FROM OLD.is_active
     OR NEW.department_id IS DISTINCT FROM OLD.department_id
     OR NEW.employee_id IS DISTINCT FROM OLD.employee_id THEN
    RAISE EXCEPTION 'You are not allowed to change this profile field.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_privileged_fields ON public.profiles;
CREATE TRIGGER protect_profile_privileged_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_privileged_fields();
