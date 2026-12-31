-- notify admins when a daily round is submitted
CREATE OR REPLACE FUNCTION public.notify_round_submitted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.submitted_at IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at) THEN
    INSERT INTO notifications (user_id, title, message, related_id, related_type)
    SELECT id, 'Daily round submitted', 'Room ' || NEW.room_no || ', ' || NEW.floor || ' floor - ' || NEW.taken_by, NEW.id, 'daily_round'
    FROM profiles WHERE role = 'admin' AND is_active;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_round_notify ON daily_rounds;
CREATE TRIGGER trg_round_notify AFTER INSERT OR UPDATE ON daily_rounds FOR EACH ROW EXECUTE FUNCTION public.notify_round_submitted();

-- store multiple choice answers as a list
CREATE OR REPLACE FUNCTION public.split_multi_answer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.question_snapshot->>'type' = 'multi' AND NEW.answer_value IS NOT NULL THEN
    NEW.answer_values := to_jsonb(string_to_array(NEW.answer_value, '; '));
    NEW.answer_value := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_split_multi ON feedback_answers;
CREATE TRIGGER trg_split_multi BEFORE INSERT ON feedback_answers FOR EACH ROW EXECUTE FUNCTION public.split_multi_answer();
