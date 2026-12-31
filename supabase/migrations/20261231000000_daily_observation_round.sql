CREATE TABLE IF NOT EXISTS daily_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_date date NOT NULL DEFAULT CURRENT_DATE,
  room_no text NOT NULL,
  floor text NOT NULL,
  relative_name text,
  category text,
  department text,
  description text NOT NULL,
  priority text NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low','Medium','High','Critical')),
  resolution text NOT NULL DEFAULT 'In Progress' CHECK (resolution IN ('In Progress','Resolved')),
  resolution_note text,
  resolved_at timestamptz,
  taken_by text NOT NULL,
  submitted_at timestamptz,
  discharged_at timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE daily_rounds ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON daily_rounds TO authenticated;
CREATE POLICY dr_read ON daily_rounds FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY dr_insert ON daily_rounds FOR INSERT TO authenticated WITH CHECK (public.is_active_user());
-- discharged rows are locked; only an admin can change them
CREATE POLICY dr_update ON daily_rounds FOR UPDATE TO authenticated
  USING (public.is_admin() OR (public.is_active_user() AND discharged_at IS NULL))
  WITH CHECK (public.is_active_user());
