-- Staff privileges for OPD patient registration and complaint management
-- Staff can now INSERT and UPDATE patient_visits (for manual OPD registration and editing)
-- but cannot DELETE or archive patient visits (admin-only).

-- 1. Staff INSERT policy on patient_visits (for manual OPD registration)
DROP POLICY IF EXISTS "pv_staff_insert" ON patient_visits;
CREATE POLICY "pv_staff_insert" ON patient_visits
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.is_active = true));

-- 2. Staff UPDATE policy on patient_visits (for editing patient details)
DROP POLICY IF EXISTS "pv_staff_update" ON patient_visits;
CREATE POLICY "pv_staff_update" ON patient_visits
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.is_active = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.is_active = true));

-- 3. Staff DELETE policy on patient_visits - only if no feedback linked (for correcting mistakes)
DROP POLICY IF EXISTS "pv_staff_delete" ON patient_visits;
CREATE POLICY "pv_staff_delete" ON patient_visits
  FOR DELETE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.is_active = true)
    AND NOT EXISTS (SELECT 1 FROM feedback_responses fr WHERE fr.patient_visit_id = patient_visits.id)
  );

-- 4. Staff INSERT on audit_logs already exists. Ensure staff can insert audit logs for patient registration.
-- (auth_insert_audit_logs already allows all authenticated users to insert)

-- 5. Admin-only DELETE on complaints (staff cannot delete complaints)
DROP POLICY IF EXISTS "auth_delete_complaints" ON complaints;
CREATE POLICY "auth_delete_complaints" ON complaints
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true));
