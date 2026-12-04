BEGIN;

CREATE OR REPLACE FUNCTION public.clear_legacy_restrictions_before_permanent_ban()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.ban_type <> 'permanent' THEN
    RETURN NEW;
  END IF;

  UPDATE public.admin_user_bans
     SET lifted_by = NEW.banned_by,
         lifted_at = CASE
           WHEN expires_at IS NOT NULL AND expires_at <= NEW.banned_at THEN expires_at
           ELSE NEW.banned_at
         END,
         lift_reason = 'Superseded by an administrator permanent ban',
         expiration_processed_at = CASE
           WHEN expires_at IS NOT NULL AND expires_at <= NEW.banned_at
             THEN COALESCE(expiration_processed_at, NEW.banned_at)
           ELSE expiration_processed_at
         END,
         reversed_by = CASE WHEN ban_type = 'suspension' THEN NEW.banned_by ELSE reversed_by END,
         reversed_at = CASE WHEN ban_type = 'suspension' THEN NEW.banned_at ELSE reversed_at END,
         reversal_reason = CASE
           WHEN ban_type = 'suspension' THEN 'Superseded by an administrator permanent ban'
           ELSE reversal_reason
         END
   WHERE user_id = NEW.user_id
     AND ban_type IN ('posting', 'suspension')
     AND lifted_at IS NULL;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_legacy_restrictions_before_permanent_ban()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tr_clear_legacy_restrictions_before_permanent_ban
  ON public.admin_user_bans;
CREATE TRIGGER tr_clear_legacy_restrictions_before_permanent_ban
BEFORE INSERT ON public.admin_user_bans
FOR EACH ROW
EXECUTE FUNCTION public.clear_legacy_restrictions_before_permanent_ban();

NOTIFY pgrst, 'reload schema';

COMMIT;
