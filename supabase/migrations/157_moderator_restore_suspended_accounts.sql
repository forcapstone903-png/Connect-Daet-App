BEGIN;

CREATE OR REPLACE FUNCTION public.moderator_restore_suspended_account(
  p_admin_id UUID,
  p_user_id UUID,
  p_new_status TEXT,
  p_reason TEXT DEFAULT NULL,
  p_duration_days INTEGER DEFAULT NULL,
  p_report_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target public.info_users%ROWTYPE;
  v_report public.info_moderation%ROWTYPE;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_reason TEXT := NULLIF(BTRIM(p_reason), '');
  v_restriction_id UUID;
  v_decision_id UUID;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Trusted server access is required';
  END IF;
  IF p_admin_id IS NULL OR NOT public.is_staff_in(p_admin_id, ARRAY['moderator']) THEN
    RAISE EXCEPTION 'Only an active moderator can restore a suspended account';
  END IF;
  IF p_user_id IS NULL OR p_new_status IS DISTINCT FROM 'active' OR p_duration_days IS NOT NULL THEN
    RAISE EXCEPTION 'A moderator restore must target an account status of active';
  END IF;
  IF v_reason IS NOT NULL AND char_length(v_reason) > 5000 THEN
    RAISE EXCEPTION 'The moderation reason is too long';
  END IF;

  SELECT * INTO v_target
    FROM public.info_users
   WHERE id = p_user_id
   FOR UPDATE;
  IF NOT FOUND OR v_target.account_deactivated_at IS NOT NULL
     OR v_target.deletion_requested_at IS NOT NULL THEN
    RAISE EXCEPTION 'The account is not eligible for moderator action';
  END IF;
  IF v_target.status <> 'suspended' THEN
    RAISE EXCEPTION 'Moderators can only restore suspended accounts';
  END IF;
  IF lower(COALESCE(v_target.user_type, '')) IN ('admin', 'administrator', 'tourism_officer', 'moderator') THEN
    RAISE EXCEPTION 'Staff account status must be managed through staff administration';
  END IF;
  IF EXISTS (
    SELECT 1
      FROM public.admin_user_bans
     WHERE user_id = p_user_id
       AND ban_type = 'permanent'
       AND lifted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Moderators can only restore suspended accounts without an unreversed permanent ban';
  END IF;

  IF p_report_id IS NOT NULL THEN
    SELECT * INTO v_report
      FROM public.info_moderation
     WHERE id = p_report_id
       AND reported_user_id = p_user_id
     FOR UPDATE;
    IF NOT FOUND OR v_report.status NOT IN ('open', 'pending', 'reviewing') THEN
      RAISE EXCEPTION 'Select an open report for this account';
    END IF;
    IF v_reason IS NULL THEN
      v_reason := COALESCE(
        NULLIF(BTRIM(v_report.reason), ''),
        'Related ' || COALESCE(NULLIF(BTRIM(v_report.report_type), ''), 'account') || ' report under review'
      );
    END IF;
  END IF;
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'A moderation reason or related open report is required';
  END IF;
  IF char_length(v_reason) > 5000 THEN
    RAISE EXCEPTION 'The moderation reason is too long';
  END IF;

  WITH lifted_restrictions AS (
    UPDATE public.admin_user_bans
       SET lifted_by = p_admin_id,
           lifted_at = v_now,
           lift_reason = v_reason
     WHERE user_id = p_user_id
       AND ban_type = 'suspension'
       AND lifted_at IS NULL
     RETURNING id, banned_at
  )
  SELECT id INTO v_restriction_id
    FROM lifted_restrictions
   ORDER BY banned_at DESC
   LIMIT 1;

  UPDATE public.info_users
     SET status = 'active',
         updated_at = v_now
   WHERE id = p_user_id;

  IF p_report_id IS NOT NULL THEN
    UPDATE public.info_moderation
       SET status = 'resolved',
           resolution = 'Moderator restored this account: ' || v_reason,
           moderation_notes = v_reason,
           assigned_to = p_admin_id,
           resolved_at = v_now,
           updated_at = v_now
     WHERE id = p_report_id;
  END IF;

  INSERT INTO public.moderation_decisions (
    case_id, affected_user_id, reviewer_id, reviewer_role, decision_type,
    violation_category, reason, reviewer_remarks, previous_status, new_status,
    suspension_duration_days, effective_at, expires_at, created_at
  )
  VALUES (
    p_report_id, p_user_id, p_admin_id, 'moderator', 'SUSPENSION_LIFTED',
    v_report.report_type, v_reason, v_reason, v_target.status, 'active',
    NULL, NULL, NULL, v_now
  )
  RETURNING id INTO v_decision_id;

  INSERT INTO public.info_notifications (
    user_id, title, message, type, is_read, link, actor_id,
    moderation_decision_id, created_at, updated_at
  )
  VALUES (
    p_user_id,
    'Account restored',
    'Your account is now active again. You can access and use your account normally.',
    'success',
    FALSE,
    '/info/user/moderation-details/' || v_decision_id::TEXT,
    p_admin_id,
    v_decision_id,
    v_now,
    v_now
  );

  INSERT INTO public.info_audit_log (
    user_id, action, table_name, record_id, changes, created_at
  )
  VALUES (
    p_admin_id,
    'suspension_lifted',
    CASE WHEN v_restriction_id IS NOT NULL THEN 'admin_user_bans' ELSE 'info_users' END,
    COALESCE(v_restriction_id, p_user_id),
    jsonb_build_object(
      'affectedUserId', p_user_id,
      'actorId', p_admin_id,
      'actorRole', 'moderator',
      'previousStatus', v_target.status,
      'newStatus', 'active',
      'action', 'SUSPENSION_LIFTED',
      'reason', v_reason,
      'timestamp', v_now,
      'relatedReportId', p_report_id,
      'moderationDecisionId', v_decision_id
    ),
    v_now
  );

  RETURN jsonb_build_object(
    'decision_id', v_decision_id,
    'restriction_id', v_restriction_id,
    'user_id', p_user_id,
    'action', 'SUSPENSION_LIFTED',
    'previous_status', v_target.status,
    'new_status', 'active',
    'duration_days', NULL,
    'expires_at', NULL,
    'effective_at', v_now,
    'case_id', p_report_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.moderator_restore_suspended_account(UUID, UUID, TEXT, TEXT, INTEGER, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.moderator_restore_suspended_account(UUID, UUID, TEXT, TEXT, INTEGER, UUID)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
