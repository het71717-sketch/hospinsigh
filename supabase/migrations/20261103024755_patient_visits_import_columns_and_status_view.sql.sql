ALTER TABLE public.patient_visits
  ADD COLUMN IF NOT EXISTS age text,
  ADD COLUMN IF NOT EXISTS ward_class text,
  ADD COLUMN IF NOT EXISTS extra jsonb;

DROP VIEW IF EXISTS public.patient_visits_with_status;
CREATE VIEW public.patient_visits_with_status
WITH (security_invoker = true) AS
SELECT pv.*,
  COALESCE(pv.department_id, d.department_id) AS effective_department_id,
  EXISTS (SELECT 1 FROM feedback_responses fr WHERE fr.patient_visit_id = pv.id) AS has_feedback,
  (SELECT fr.id FROM feedback_responses fr WHERE fr.patient_visit_id = pv.id
     ORDER BY fr.submitted_at DESC LIMIT 1) AS feedback_response_id
FROM patient_visits pv
LEFT JOIN doctors d ON d.id = pv.doctor_id;
GRANT SELECT ON public.patient_visits_with_status TO authenticated;
