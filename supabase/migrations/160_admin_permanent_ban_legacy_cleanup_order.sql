BEGIN;

CREATE OR REPLACE FUNCTION public.admin_approve_permanent_ban_with_legacy_cleanup(
  p_admin_id UUID,
  p_action TEXT,
  p_user_id UUID DEFAULT NULL,
  p_investigation_id UUID DEFAULT NULL,
  p_reason TEXT DEFAULT NULL,
  p_duration_days INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target_user_id UUID;
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Trusted server access is required';
  END IF;
  IF p_action IS DISTINCT FROM 'approve_permanent_ban'
     OR p_user_id IS NOT NULL
     OR p_duration_days IS NOT NULL THEN
    RAISE EXCEPTION 'Invalid permanent ban approval request';
  END IF;

  SELECT affected_user_id
    INTO v_target_user_id
    FROM public.account_moderation_investigations
   WHERE id = p_investigation_id
   FOR UPDATE;

  IF FOUND THEN
    PERFORM 1
      FROM public.info_users
     WHERE id = v_target_user_id
     FOR UPDATE;

    UPDATE public.admin_user_bans
       SET lifted_by = p_admin_id,
           lifted_at = CASE
             WHEN expires_at IS NOT NULL AND expires_at <= v_now THEN expires_at
             ELSE v_now
           END,
           lift_reason = 'Superseded by an administrator permanent ban',
           expiration_processed_at = CASE
             WHEN expires_at IS NOT NULL AND expires_at <= v_now
               THEN COALESCE(expiration_processed_at, v_now)
             ELSE expiration_processed_at
           END,
           reversed_by = CASE WHEN ban_type = 'suspension' THEN p_admin_id ELSE reversed_by END,
           reversed_at = CASE WHEN ban_type = 'suspension' THEN v_now ELSE reversed_at END,
           reversal_reason = CASE
             WHEN ban_type = 'suspension' THEN 'Superseded by an administrator permanent ban'
             ELSE reversal_reason
           END
     WHERE user_id = v_target_user_id
       AND ban_type IN ('posting', 'suspension')
       AND lifted_at IS NULL;
  END IF;

  RETURN public.admin_account_oversight_action(
    p_admin_id,
    p_action,
    p_user_id,
    p_investigation_id,
    p_reason,
    p_duration_days
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_approve_permanent_ban_with_legacy_cleanup(UUID, TEXT, UUID, UUID, TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_approve_permanent_ban_with_legacy_cleanup(UUID, TEXT, UUID, UUID, TEXT, INTEGER)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
