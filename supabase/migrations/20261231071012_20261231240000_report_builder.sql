/*
# Add Patient Feedback Report Builder storage

1. New tables
- `report_templates`: saved report layouts and filter/chart configuration. `created_by` records the admin who owns the template.
- `report_custom_columns`: reusable admin-defined columns with a type and optional dropdown values. Columns are soft-deleted with `is_active = false`.
- `report_custom_values`: one saved value per custom column and feedback response. Values remain when a column is deactivated.
2. Security
- Enables RLS on all three tables.
- Grants authenticated users only the table privileges used by the report builder.
- Four separate policies per table allow only active administrators to read, create, update, or delete rows.
3. Integrity
- Custom values reference both their column and feedback response.
- A unique constraint prevents duplicate values for the same column and response.
- `created_by` and `updated_by` default to the current authenticated account.
4. Important notes
- Deleting a custom column through the interface must use an update to `is_active = false`, preserving its saved values.
- Existing feedback data is not changed.
*/

CREATE TABLE IF NOT EXISTS report_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS report_custom_columns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  type text NOT NULL CHECK (type IN ('text', 'number', 'date', 'dropdown')),
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS report_custom_values (
  column_id uuid NOT NULL REFERENCES report_custom_columns(id),
  response_id uuid NOT NULL REFERENCES feedback_responses(id),
  value text,
  updated_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (column_id, response_id)
);

CREATE INDEX IF NOT EXISTS report_templates_created_by_idx ON report_templates(created_by, updated_at DESC);
CREATE INDEX IF NOT EXISTS report_custom_columns_active_idx ON report_custom_columns(is_active, created_at DESC);
CREATE INDEX IF NOT EXISTS report_custom_values_response_idx ON report_custom_values(response_id);

ALTER TABLE report_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_custom_columns ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_custom_values ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON report_templates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON report_custom_columns TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON report_custom_values TO authenticated;

DROP POLICY IF EXISTS "Active admins read report templates" ON report_templates;
CREATE POLICY "Active admins read report templates" ON report_templates FOR SELECT TO authenticated USING (is_admin() AND is_active_user());
DROP POLICY IF EXISTS "Active admins create report templates" ON report_templates;
CREATE POLICY "Active admins create report templates" ON report_templates FOR INSERT TO authenticated WITH CHECK (is_admin() AND is_active_user() AND created_by = auth.uid());
DROP POLICY IF EXISTS "Active admins update report templates" ON report_templates;
CREATE POLICY "Active admins update report templates" ON report_templates FOR UPDATE TO authenticated USING (is_admin() AND is_active_user()) WITH CHECK (is_admin() AND is_active_user() AND created_by = auth.uid());
DROP POLICY IF EXISTS "Active admins delete report templates" ON report_templates;
CREATE POLICY "Active admins delete report templates" ON report_templates FOR DELETE TO authenticated USING (is_admin() AND is_active_user());

DROP POLICY IF EXISTS "Active admins read report custom columns" ON report_custom_columns;
CREATE POLICY "Active admins read report custom columns" ON report_custom_columns FOR SELECT TO authenticated USING (is_admin() AND is_active_user());
DROP POLICY IF EXISTS "Active admins create report custom columns" ON report_custom_columns;
CREATE POLICY "Active admins create report custom columns" ON report_custom_columns FOR INSERT TO authenticated WITH CHECK (is_admin() AND is_active_user() AND created_by = auth.uid());
DROP POLICY IF EXISTS "Active admins update report custom columns" ON report_custom_columns;
CREATE POLICY "Active admins update report custom columns" ON report_custom_columns FOR UPDATE TO authenticated USING (is_admin() AND is_active_user()) WITH CHECK (is_admin() AND is_active_user() AND created_by = auth.uid());
DROP POLICY IF EXISTS "Active admins delete report custom columns" ON report_custom_columns;
CREATE POLICY "Active admins delete report custom columns" ON report_custom_columns FOR DELETE TO authenticated USING (is_admin() AND is_active_user());

DROP POLICY IF EXISTS "Active admins read report custom values" ON report_custom_values;
CREATE POLICY "Active admins read report custom values" ON report_custom_values FOR SELECT TO authenticated USING (is_admin() AND is_active_user());
DROP POLICY IF EXISTS "Active admins create report custom values" ON report_custom_values;
CREATE POLICY "Active admins create report custom values" ON report_custom_values FOR INSERT TO authenticated WITH CHECK (is_admin() AND is_active_user() AND updated_by = auth.uid());
DROP POLICY IF EXISTS "Active admins update report custom values" ON report_custom_values;
CREATE POLICY "Active admins update report custom values" ON report_custom_values FOR UPDATE TO authenticated USING (is_admin() AND is_active_user()) WITH CHECK (is_admin() AND is_active_user() AND updated_by = auth.uid());
DROP POLICY IF EXISTS "Active admins delete report custom values" ON report_custom_values;
CREATE POLICY "Active admins delete report custom values" ON report_custom_values FOR DELETE TO authenticated USING (is_admin() AND is_active_user());