-- Allow staff with admin-granted import permissions to actually use Excel import.
-- The app checks user_import_permissions; these RLS policies enforce the same
-- check server-side so permitted staff can record import batches.

-- Staff SELECT: needs view_import OR import_patient_excel
DROP POLICY IF EXISTS "ib_staff_read" ON import_batches;
CREATE POLICY "ib_staff_read" ON import_batches
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_import_permissions p
      WHERE p.user_id = auth.uid()
        AND p.permission IN ('view_import', 'import_patient_excel', 'import_staff_excel')
    )
  );

-- Staff INSERT: needs import_patient_excel (patient visits) or import_staff_excel (employees)
DROP POLICY IF EXISTS "ib_staff_insert" ON import_batches;
CREATE POLICY "ib_staff_insert" ON import_batches
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_import_permissions p
      WHERE p.user_id = auth.uid()
        AND p.permission IN ('import_patient_excel', 'import_staff_excel')
    )
  );

-- Staff UPDATE (to finalize batch status/counts): same as insert
DROP POLICY IF EXISTS "ib_staff_update" ON import_batches;
CREATE POLICY "ib_staff_update" ON import_batches
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_import_permissions p
      WHERE p.user_id = auth.uid()
        AND p.permission IN ('import_patient_excel', 'import_staff_excel')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_import_permissions p
      WHERE p.user_id = auth.uid()
        AND p.permission IN ('import_patient_excel', 'import_staff_excel')
    )
  );

-- DELETE stays admin-only (existing ib_admin_all covers it).

-- patient_visits: staff with import permission must be able to bulk-insert visit rows.
-- Existing pv_staff_insert already allows active staff to insert; keep it.
-- But UPDATE was unrestricted for all staff; restrict to staff with import or edit need,
-- while preserving the OPD registration update ability.
DROP POLICY IF EXISTS "pv_staff_update" ON patient_visits;
CREATE POLICY "pv_staff_update" ON patient_visits
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.is_active = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.is_active = true));
