-- Unified OPD/IPD Complaint Management
-- Expands complaints table for standalone complaint registration (not just feedback-linked),
-- adds assigned department/staff, reported_at, complaint category, and patient_visit_id link.

-- 1. Add columns to complaints table for unified complaint management
ALTER TABLE complaints
  ADD COLUMN IF NOT EXISTS patient_visit_id uuid REFERENCES patient_visits(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_department_id uuid REFERENCES departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_staff_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reported_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS reported_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reported_by_name text,
  ADD COLUMN IF NOT EXISTS resolved_by_name text,
  ADD COLUMN IF NOT EXISTS complaint_category text;

-- 2. Expand priority to include 'critical' (maps to the user's Low/Medium/High/Critical requirement)
ALTER TABLE complaints DROP CONSTRAINT IF EXISTS complaints_priority_check;
ALTER TABLE complaints ADD CONSTRAINT complaints_priority_check
  CHECK (priority IN ('low','normal','high','urgent','critical'));

-- 3. Make response_id nullable so complaints can be standalone (linked to a visit instead)
ALTER TABLE complaints ALTER COLUMN response_id DROP NOT NULL;

-- 4. Indexes for complaint dashboard filtering
CREATE INDEX IF NOT EXISTS idx_complaints_patient_visit ON complaints(patient_visit_id) WHERE patient_visit_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_complaints_assigned_dept ON complaints(assigned_department_id) WHERE assigned_department_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_complaints_priority ON complaints(priority);
CREATE INDEX IF NOT EXISTS idx_complaints_reported_at ON complaints(reported_at DESC);

-- 5. Grant and RLS: complaints already have auth_read/insert/update policies.
-- Ensure authenticated role has DELETE for admin complaint management.
GRANT SELECT, INSERT, UPDATE, DELETE ON complaints TO authenticated;

-- 6. Expand audit_logs action constraint for complaint lifecycle
ALTER TABLE audit_logs DROP CONSTRAINT IF EXISTS audit_logs_action_check;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_action_check CHECK (
  action = ANY (ARRAY['insert','update','delete','export','bulk_export','print','login','logout',
  'password_change','user_created','status_change','publish_form','role_change','user_deactivated',
  'patient_import_started','patient_import_completed','patient_record_updated','patient_record_archived',
  'patient_registered_manually',
  'feedback_linked_to_visit','complaint_assigned','complaint_status_changed','complaint_resolved',
  'complaint_reopened','complaint_created','complaint_closed','setting_changed'])
);

-- 7. Trigger to log complaint status changes automatically
CREATE OR REPLACE FUNCTION public.trigger_complaint_status_log() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  v_changed_by uuid := auth.uid();
  v_changed_by_name text;
BEGIN
  SELECT full_name INTO v_changed_by_name FROM profiles WHERE id = v_changed_by;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO complaint_status_history (complaint_id, old_status, new_status, changed_by, changed_by_name)
    VALUES (NEW.id, OLD.status, NEW.status, v_changed_by, COALESCE(v_changed_by_name, ''));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS complaint_status_change ON complaints;
CREATE TRIGGER complaint_status_change BEFORE UPDATE ON complaints
  FOR EACH ROW EXECUTE FUNCTION public.trigger_complaint_status_log();

REVOKE EXECUTE ON FUNCTION public.trigger_complaint_status_log() FROM PUBLIC;
