/*
# Configure private voice-note storage

1. New storage configuration
- Creates the private `voice-notes` bucket when it does not exist.
- Limits uploads to WebM audio and 10 MB per file.

2. Security
- Anonymous and signed-in patients may upload only WebM files under the `voice-notes/` path.
- Only active authenticated Avron staff may read voice-note objects.
- No public bucket access is enabled.

3. Compatibility notes
- This is additive and does not alter patient feedback rows.
- Voice-note upload remains optional; a storage failure must not discard saved text feedback.
*/

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('voice-notes', 'voice-notes', false, 10485760, ARRAY['audio/webm']::text[])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['audio/webm']::text[];

DROP POLICY IF EXISTS "voice_notes_patient_upload" ON storage.objects;
CREATE POLICY "voice_notes_patient_upload"
ON storage.objects FOR INSERT
TO anon, authenticated
WITH CHECK (
  bucket_id = 'voice-notes'
  AND name ~ '^voice-notes/[0-9a-fA-F-]+\\.webm$'
);

DROP POLICY IF EXISTS "voice_notes_staff_read" ON storage.objects;
CREATE POLICY "voice_notes_staff_read"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'voice-notes'
  AND EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE profiles.id = auth.uid()
      AND profiles.is_active = true
      AND profiles.role IN ('md', 'admin')
  )
);
