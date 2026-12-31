/*
# Per-question image and video attachments for feedback

1. Table changes (feedback_attachments)
- New column question_id: links each attachment to the feedback question it belongs to. ON DELETE SET NULL keeps the file record if a question is later removed.
- file_type now accepts 'image', 'video' or 'audio' (audio is kept for existing voice notes).
- Index on (response_id, question_id) for loading attachments per answer.
- Existing rows are unchanged.

2. Storage
- New private bucket feedback-attachments: JPEG, PNG, WebP, GIF, MP4, WebM and QuickTime files up to 50 MB.
- Upload allowed only to signed-in active staff; objects must be named <response>/<question>/<file>.
- Read allowed only to signed-in active staff. The bucket is not public.

3. Security
- Table is RLS-enabled already; existing policies are kept. Authenticated users get the SELECT, INSERT and DELETE privileges the app uses.
- No anonymous access is added.
*/

ALTER TABLE public.feedback_attachments ADD COLUMN IF NOT EXISTS question_id uuid REFERENCES public.feedback_questions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS feedback_attachments_response_question_idx ON public.feedback_attachments (response_id, question_id);

ALTER TABLE public.feedback_attachments DROP CONSTRAINT IF EXISTS feedback_attachments_file_type_check;
ALTER TABLE public.feedback_attachments ADD CONSTRAINT feedback_attachments_file_type_check CHECK (file_type IN ('image', 'video', 'audio'));

GRANT SELECT, INSERT, DELETE ON public.feedback_attachments TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'feedback-attachments',
  'feedback-attachments',
  false,
  52428800,
  ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime']::text[];

DROP POLICY IF EXISTS "feedback_attachments_staff_upload" ON storage.objects;
CREATE POLICY "feedback_attachments_staff_upload"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'feedback-attachments'
  AND public.is_active_user()
  AND name ~ '^[0-9a-fA-F-]+/[0-9a-fA-F-]+/[0-9a-fA-F-]+\.(jpg|jpeg|png|webp|gif|mp4|webm|mov)$'
);

DROP POLICY IF EXISTS "feedback_attachments_staff_read" ON storage.objects;
CREATE POLICY "feedback_attachments_staff_read"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'feedback-attachments'
  AND public.is_active_user()
);

DROP POLICY IF EXISTS "feedback_attachments_staff_delete" ON storage.objects;
CREATE POLICY "feedback_attachments_staff_delete"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'feedback-attachments'
  AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid() AND profiles.role = 'admin' AND profiles.is_active = true
  )
);
