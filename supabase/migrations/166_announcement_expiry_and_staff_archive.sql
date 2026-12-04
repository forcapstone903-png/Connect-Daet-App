BEGIN;

UPDATE public.info_announcements AS announcement
   SET published_at = COALESCE(announcement.published_at, announcement.created_at, NOW()),
       expires_at = CASE
         WHEN announcement.expires_at IS NULL THEN
           COALESCE(announcement.published_at, announcement.created_at, NOW()) + INTERVAL '24 hours'
         ELSE LEAST(
           announcement.expires_at,
           COALESCE(announcement.published_at, announcement.created_at, NOW()) + INTERVAL '24 hours'
         )
       END
 WHERE announcement.status = 'published';

UPDATE public.info_announcements
   SET status = 'archived',
       updated_at = NOW()
 WHERE status = 'published'
   AND expires_at <= NOW();

CREATE INDEX IF NOT EXISTS info_announcements_published_expiry_idx
  ON public.info_announcements (expires_at)
  WHERE status = 'published';

CREATE OR REPLACE FUNCTION public.enforce_announcement_lifetime()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  publication_deadline TIMESTAMPTZ;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'published' AND NEW.status = 'published' THEN
    NEW.published_at := COALESCE(OLD.published_at, OLD.created_at, NEW.published_at, NOW());
    publication_deadline := NEW.published_at + INTERVAL '24 hours';
    NEW.expires_at := CASE
      WHEN OLD.expires_at IS NULL THEN publication_deadline
      ELSE LEAST(OLD.expires_at, publication_deadline)
    END;
  ELSIF NEW.status = 'published' THEN
    NEW.published_at := NOW();
    NEW.expires_at := NEW.published_at + INTERVAL '24 hours';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_enforce_announcement_lifetime ON public.info_announcements;
CREATE TRIGGER tr_enforce_announcement_lifetime
  BEFORE INSERT OR UPDATE ON public.info_announcements
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_announcement_lifetime();

DROP POLICY IF EXISTS info_announcements_select_public ON public.info_announcements;
CREATE POLICY info_announcements_select_public
  ON public.info_announcements FOR SELECT
  USING (
    (status = 'published' AND expires_at IS NOT NULL AND expires_at > NOW())
    OR public.is_admin(auth.uid())
    OR public.is_moderator(auth.uid())
  );

CREATE OR REPLACE FUNCTION public.archive_expired_announcements()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  archived_count INTEGER;
BEGIN
  UPDATE public.info_announcements
     SET status = 'archived',
         updated_at = NOW()
   WHERE status = 'published'
     AND expires_at IS NOT NULL
     AND expires_at <= NOW();

  GET DIAGNOSTICS archived_count = ROW_COUNT;
  RETURN archived_count;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_expired_announcements() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_expired_announcements() TO service_role;

COMMIT;

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.unschedule(jobid)
    FROM cron.job
   WHERE jobname = 'archive-expired-announcements';
  PERFORM cron.schedule(
    'archive-expired-announcements',
    '* * * * *',
    'SELECT public.archive_expired_announcements()'
  );
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE '166: pg_cron unavailable (%); expired announcements remain hidden and are represented in the staff archive when viewed.', SQLERRM;
END $$;
