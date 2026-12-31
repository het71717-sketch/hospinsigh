/*
# Platform Upgrade: Patient Visits, Complaint Lifecycle, App Settings

## Purpose
Adds the patient-visit master table (for import + verified lookup), an import
batch table, complaint lifecycle enhancements (investigation notes, closed
timestamp, complaint status history), a general app-settings key-value
table, and a link from feedback_responses to the originating patient visit.
Also adds the lookup_visit SECURITY DEFINER function used by the tablet to
prefill verified visit data.

## New Tables
### import_batches (created first — patient_visits references it)
- id, filename, total_rows, inserted, updated, skipped, rejected, status, created_by, created_at

### patient_visits
- id (uuid PK)
- uhid (text, required), patient_name (text, required), visit_number (text, required)
- patient_type (OPD|IPD), department_id FK, doctor_id FK
- admission_date, discharge_date, opd_visit_date, mobile_number, ward_type, room_number
- import_batch_id FK → import_batches, is_archived, source, created_at, updated_at
- Unique on (lower trim uhid, visit_number)

### complaint_status_history
- complaint_id FK CASCADE, old_status, new_status, changed_by, changed_by_name, notes, changed_at

### app_settings
- key unique, value, description, updated_by, updated_at

## Modified Tables
### complaints: add assigned_at, closed_at, investigation_notes, resolved_by
### feedback_responses: add patient_visit_id FK

## Security
- RLS on all new tables. patient_visits + import_batches: admin only.
- complaint_status_history: authenticated read+insert.
- app_settings: admin all, authenticated read.
- lookup_visit: authenticated only.
*/

-- 1. import_batches FIRST
CREATE TABLE IF NOT EXISTS import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  filename text NOT NULL,
  total_rows integer NOT NULL DEFAULT 0,
  inserted integer NOT NULL DEFAULT 0,
  updated integer NOT NULL DEFAULT 0,
  skipped integer NOT NULL DEFAULT 0,
  rejected integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE import_batches ENABLE ROW LEVEL SECURITY;

-- 2. patient_visits
CREATE TABLE IF NOT EXISTS patient_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  uhid text NOT NULL,
  patient_name text NOT NULL,
  visit_number text NOT NULL,
  patient_type text NOT NULL CHECK (patient_type IN ('OPD','IPD')),
  department_id uuid REFERENCES departments(id) ON DELETE SET NULL,
  doctor_id uuid REFERENCES doctors(id) ON DELETE SET NULL,
  admission_date date,
  discharge_date date,
  opd_visit_date date,
  mobile_number text,
  ward_type text,
  room_number text,
  import_batch_id uuid REFERENCES import_batches(id) ON DELETE SET NULL,
  is_archived boolean NOT NULL DEFAULT false,
  source text NOT NULL DEFAULT 'import',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_patient_visits_uhid_visit
  ON patient_visits (lower(trim(uhid)), visit_number);
CREATE INDEX IF NOT EXISTS idx_patient_visits_uhid ON patient_visits (uhid);
CREATE INDEX IF NOT EXISTS idx_patient_visits_lookup ON patient_visits (patient_type, department_id);
CREATE INDEX IF NOT EXISTS idx_patient_visits_batch ON patient_visits (import_batch_id);
ALTER TABLE patient_visits ENABLE ROW LEVEL SECURITY;

-- 3. complaint_status_history
CREATE TABLE IF NOT EXISTS complaint_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  old_status text,
  new_status text NOT NULL,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_by_name text,
  notes text,
  changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE complaint_status_history ENABLE ROW LEVEL SECURITY;

-- 4. app_settings
CREATE TABLE IF NOT EXISTS app_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text UNIQUE NOT NULL,
  value text,
  description text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

-- 5. complaints enhancements
ALTER TABLE complaints
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS investigation_notes text,
  ADD COLUMN IF NOT EXISTS resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- 6. feedback_responses link
ALTER TABLE feedback_responses
  ADD COLUMN IF NOT EXISTS patient_visit_id uuid REFERENCES patient_visits(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_feedback_responses_visit ON feedback_responses(patient_visit_id) WHERE patient_visit_id IS NOT NULL;

-- 7. RLS policies

-- patient_visits: admin CRUD via FOR ALL, staff read via separate SELECT policy
GRANT SELECT, INSERT, UPDATE, DELETE ON patient_visits TO authenticated;

DROP POLICY IF EXISTS "pv_admin_all" ON patient_visits;
CREATE POLICY "pv_admin_all" ON patient_visits
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true));

DROP POLICY IF EXISTS "pv_staff_read" ON patient_visits;
CREATE POLICY "pv_staff_read" ON patient_visits
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'staff' AND p.is_active = true));

-- import_batches: admin only
GRANT SELECT, INSERT, UPDATE, DELETE ON import_batches TO authenticated;
DROP POLICY IF EXISTS "ib_admin_all" ON import_batches;
CREATE POLICY "ib_admin_all" ON import_batches
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true));

-- complaint_status_history
GRANT SELECT, INSERT ON complaint_status_history TO authenticated;
DROP POLICY IF EXISTS "csh_read" ON complaint_status_history;
CREATE POLICY "csh_read" ON complaint_status_history FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "csh_insert" ON complaint_status_history;
CREATE POLICY "csh_insert" ON complaint_status_history FOR INSERT TO authenticated WITH CHECK (true);

-- app_settings
GRANT SELECT ON app_settings TO authenticated;
GRANT INSERT, UPDATE, DELETE ON app_settings TO authenticated;
DROP POLICY IF EXISTS "as_admin_all" ON app_settings;
CREATE POLICY "as_admin_all" ON app_settings
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true));
DROP POLICY IF EXISTS "as_authed_read" ON app_settings;
CREATE POLICY "as_authed_read" ON app_settings FOR SELECT TO authenticated USING (true);

-- 8. lookup_visit function
CREATE OR REPLACE FUNCTION public.lookup_visit(p_uhid text, p_visit_number text, p_patient_type text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  v_result jsonb;
  v_count integer;
BEGIN
  IF p_uhid IS NULL OR length(trim(p_uhid)) = 0 THEN RAISE EXCEPTION 'UHID is required'; END IF;
  IF p_visit_number IS NULL OR length(trim(p_visit_number)) = 0 THEN RAISE EXCEPTION 'Visit number is required'; END IF;
  IF p_patient_type NOT IN ('OPD','IPD') THEN RAISE EXCEPTION 'Invalid patient type'; END IF;

  SELECT COUNT(*) INTO v_count FROM patient_visits pv
  WHERE lower(trim(pv.uhid)) = lower(trim(p_uhid)) AND pv.visit_number = p_visit_number AND pv.is_archived = false;
  IF v_count = 0 THEN RAISE EXCEPTION 'Visit not found'; END IF;

  SELECT jsonb_build_object(
    'id', pv.id, 'uhid', pv.uhid, 'patient_name', pv.patient_name, 'visit_number', pv.visit_number,
    'patient_type', pv.patient_type, 'department_id', pv.department_id, 'department_name', d.name,
    'doctor_id', pv.doctor_id, 'doctor_name', doc.name,
    'admission_date', pv.admission_date, 'discharge_date', pv.discharge_date,
    'opd_visit_date', pv.opd_visit_date, 'ward_type', pv.ward_type, 'room_number', pv.room_number
  ) INTO v_result
  FROM patient_visits pv
  LEFT JOIN departments d ON d.id = pv.department_id
  LEFT JOIN doctors doc ON doc.id = pv.doctor_id
  WHERE lower(trim(pv.uhid)) = lower(trim(p_uhid)) AND pv.visit_number = p_visit_number AND pv.is_archived = false AND pv.patient_type = p_patient_type
  LIMIT 1;

  IF v_result IS NULL THEN RAISE EXCEPTION 'Visit type mismatch'; END IF;
  RETURN v_result;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.lookup_visit(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_visit(text, text, text) TO authenticated;

-- 9. audit_logs action constraint update
ALTER TABLE audit_logs DROP CONSTRAINT IF EXISTS audit_logs_action_check;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_action_check CHECK (
  action = ANY (ARRAY['insert','update','delete','export','bulk_export','print','login','logout',
  'password_change','user_created','status_change','publish_form','role_change','user_deactivated',
  'patient_import_started','patient_import_completed','patient_record_updated','patient_record_archived',
  'feedback_linked_to_visit','complaint_assigned','complaint_status_changed','complaint_resolved',
  'complaint_reopened','setting_changed'])
);

-- 10. updated_at trigger
CREATE OR REPLACE FUNCTION public.trigger_set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
DROP TRIGGER IF EXISTS set_updated_at_patient_visits ON patient_visits;
CREATE TRIGGER set_updated_at_patient_visits BEFORE UPDATE ON patient_visits
  FOR EACH ROW EXECUTE FUNCTION public.trigger_set_updated_at();

-- 11. log_complaint_status helper
CREATE OR REPLACE FUNCTION public.log_complaint_status(
  p_complaint_id uuid, p_old_status text, p_new_status text,
  p_changed_by uuid, p_changed_by_name text, p_notes text DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public'
AS $$
BEGIN
  INSERT INTO complaint_status_history (complaint_id, old_status, new_status, changed_by, changed_by_name, notes)
  VALUES (p_complaint_id, p_old_status, p_new_status, p_changed_by, p_changed_by_name, p_notes);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.log_complaint_status(uuid, text, text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_complaint_status(uuid, text, text, uuid, text, text) TO authenticated;
