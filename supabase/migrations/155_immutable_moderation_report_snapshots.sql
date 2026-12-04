BEGIN;

ALTER TABLE public.info_moderation
  ADD COLUMN IF NOT EXISTS content_snapshot JSONB,
  ADD COLUMN IF NOT EXISTS snapshot_captured_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'info_moderation_snapshot_pair_check'
       AND conrelid = 'public.info_moderation'::regclass
  ) THEN
    ALTER TABLE public.info_moderation
      ADD CONSTRAINT info_moderation_snapshot_pair_check
      CHECK ((content_snapshot IS NULL) = (snapshot_captured_at IS NULL));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_moderation_report_snapshot()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (NEW.content_snapshot IS NOT NULL OR NEW.snapshot_captured_at IS NOT NULL)
       AND auth.role() IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION 'Report evidence snapshots must be captured by the trusted report service'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.content_snapshot IS DISTINCT FROM OLD.content_snapshot
     OR NEW.snapshot_captured_at IS DISTINCT FROM OLD.snapshot_captured_at THEN
    IF OLD.content_snapshot IS NOT NULL
       OR auth.role() IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION 'Report evidence snapshots are immutable'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_moderation_report_snapshot() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tr_guard_moderation_report_snapshot ON public.info_moderation;
CREATE TRIGGER tr_guard_moderation_report_snapshot
BEFORE INSERT OR UPDATE OF content_snapshot, snapshot_captured_at
ON public.info_moderation
FOR EACH ROW
EXECUTE FUNCTION public.guard_moderation_report_snapshot();

NOTIFY pgrst, 'reload schema';

COMMIT;
