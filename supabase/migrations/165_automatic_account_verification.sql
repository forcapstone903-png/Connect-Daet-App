BEGIN;

CREATE OR REPLACE FUNCTION public.complete_user_verification(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  account_row public.info_users%ROWTYPE;
  profile_row public.profiles%ROWTYPE;
  trust_row public.user_trust_profiles%ROWTYPE;
  pending_application_id UUID;
  was_verified BOOLEAN := FALSE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Trusted verification service access is required';
  END IF;

  SELECT * INTO account_row
    FROM public.info_users
   WHERE id = p_user_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User account not found';
  END IF;

  SELECT * INTO profile_row
    FROM public.profiles
   WHERE user_id = p_user_id;

  IF account_row.status IS DISTINCT FROM 'active'
     OR account_row.email_verified IS DISTINCT FROM TRUE
     OR account_row.created_at IS NULL
     OR account_row.created_at > NOW() - INTERVAL '7 days'
     OR COALESCE(NULLIF(BTRIM(profile_row.full_name), ''), NULLIF(BTRIM(account_row.full_name), '')) IS NULL
     OR COALESCE(NULLIF(BTRIM(profile_row.bio), ''), NULLIF(BTRIM(account_row.bio), '')) IS NULL
     OR COALESCE(
       NULLIF(BTRIM(profile_row.city), ''),
       NULLIF(BTRIM(account_row.city), ''),
       NULLIF(BTRIM(profile_row.country), ''),
       NULLIF(BTRIM(account_row.country), '')
     ) IS NULL
     OR EXISTS (
       SELECT 1
         FROM public.admin_user_bans
        WHERE user_id = p_user_id
          AND lifted_at IS NULL
          AND (expires_at IS NULL OR expires_at > NOW())
     )
     OR EXISTS (
       SELECT 1
         FROM public.user_warnings
        WHERE user_id = p_user_id
     ) THEN
    RETURN jsonb_build_object('completed', FALSE);
  END IF;

  SELECT * INTO trust_row
    FROM public.user_trust_profiles
   WHERE user_id = p_user_id
   FOR UPDATE;

  IF FOUND THEN
    was_verified := trust_row.is_verified;
    IF trust_row.is_verified IS DISTINCT FROM TRUE
       AND trust_row.updated_by IS NOT NULL
       AND trust_row.updated_by <> p_user_id THEN
      RETURN jsonb_build_object('completed', FALSE, 'staffManaged', TRUE);
    END IF;
  END IF;

  IF NOT FOUND THEN
    INSERT INTO public.user_trust_profiles (
      user_id, is_verified, auto_publish_override, updated_by, updated_at
    )
    VALUES (p_user_id, TRUE, TRUE, p_user_id, NOW());
    trust_row.is_verified := TRUE;
    trust_row.auto_publish_override := TRUE;
  ELSIF trust_row.is_verified IS DISTINCT FROM TRUE THEN
    UPDATE public.user_trust_profiles
       SET is_verified = TRUE,
           auto_publish_override = TRUE,
           updated_by = p_user_id,
           updated_at = NOW()
     WHERE user_id = p_user_id;
    trust_row.is_verified := TRUE;
    trust_row.auto_publish_override := TRUE;
  END IF;

  UPDATE public.verification_applications
     SET status = 'approved',
         review_notes = 'Automatically completed after all account verification checks passed.',
         reviewed_at = NOW()
   WHERE user_id = p_user_id
     AND status = 'pending'
  RETURNING id INTO pending_application_id;

  IF NOT was_verified OR pending_application_id IS NOT NULL THEN
    INSERT INTO public.user_trust_audit_log (
      actor_id, user_id, application_id, action, changes
    )
    VALUES (
      p_user_id,
      p_user_id,
      pending_application_id,
      'automatic_verification_completed',
      jsonb_build_object(
        'is_verified', TRUE,
        'auto_publish_override', trust_row.auto_publish_override
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'completed', TRUE,
    'isVerified', trust_row.is_verified,
    'autoPublishOverride', trust_row.auto_publish_override
  );
END;
$$;
REVOKE ALL ON FUNCTION public.complete_user_verification(UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_user_verification(UUID)
  TO service_role;

COMMIT;
