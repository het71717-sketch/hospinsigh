ALTER TABLE feedback_questions ADD COLUMN IF NOT EXISTS options_gu jsonb, ADD COLUMN IF NOT EXISTS options_hi jsonb;
ALTER TABLE daily_rounds ADD COLUMN IF NOT EXISTS voice_path text;
INSERT INTO storage.buckets (id, name, public) VALUES ('round-voice', 'round-voice', false) ON CONFLICT (id) DO NOTHING;
CREATE POLICY round_voice_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'round-voice' AND public.is_active_user());
CREATE POLICY round_voice_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'round-voice' AND public.is_active_user());
