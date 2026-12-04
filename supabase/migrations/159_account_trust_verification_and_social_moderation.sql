BEGIN;

CREATE TABLE IF NOT EXISTS public.user_trust_profiles (
  user_id UUID PRIMARY KEY REFERENCES public.info_users(id) ON DELETE CASCADE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  auto_publish_override BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES public.info_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (NOT auto_publish_override OR is_verified)
);

ALTER TABLE public.user_trust_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_trust_profiles FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_trust_profiles TO service_role;

CREATE TABLE IF NOT EXISTS public.verification_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.info_users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 20 AND 1000),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  review_notes TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by UUID REFERENCES public.info_users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS verification_applications_one_pending_per_user_idx
  ON public.verification_applications (user_id)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS verification_applications_queue_idx
  ON public.verification_applications (submitted_at ASC)
  WHERE status = 'pending';
ALTER TABLE public.verification_applications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.verification_applications FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.verification_applications TO service_role;

CREATE TABLE IF NOT EXISTS public.user_trust_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.info_users(id) ON DELETE SET NULL,
  user_id UUID REFERENCES public.info_users(id) ON DELETE SET NULL,
  application_id UUID REFERENCES public.verification_applications(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  changes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS user_trust_audit_log_user_created_idx
  ON public.user_trust_audit_log (user_id, created_at DESC);
ALTER TABLE public.user_trust_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_trust_audit_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_trust_audit_log TO service_role;

CREATE TABLE IF NOT EXISTS public.social_post_moderation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_table TEXT NOT NULL CHECK (content_table IN ('info_user_posts', 'forum_threads')),
  content_id UUID NOT NULL,
  user_id UUID REFERENCES public.info_users(id) ON DELETE SET NULL,
  decision TEXT NOT NULL CHECK (decision IN ('auto_published', 'review_required', 'approved', 'rejected')),
  risk_score INTEGER CHECK (risk_score IS NULL OR risk_score BETWEEN 0 AND 100),
  risk_level TEXT CHECK (risk_level IS NULL OR risk_level IN ('unknown', 'low', 'medium', 'high')),
  flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  reason TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor_id UUID REFERENCES public.info_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS social_post_moderation_history_user_idx
  ON public.social_post_moderation_history (user_id, created_at DESC);
ALTER TABLE public.social_post_moderation_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.social_post_moderation_history FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.social_post_moderation_history TO service_role;

ALTER TABLE public.info_user_posts
  ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'queued',
  ADD COLUMN IF NOT EXISTS risk_score INTEGER,
  ADD COLUMN IF NOT EXISTS risk_level TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS moderation_reason TEXT,
  ADD COLUMN IF NOT EXISTS moderation_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS auto_approved BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS moderation_checked_at TIMESTAMPTZ;

ALTER TABLE public.forum_threads
  ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'queued',
  ADD COLUMN IF NOT EXISTS risk_score INTEGER,
  ADD COLUMN IF NOT EXISTS risk_level TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS moderation_reason TEXT,
  ADD COLUMN IF NOT EXISTS moderation_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS auto_approved BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS moderation_checked_at TIMESTAMPTZ;

DO $$
DECLARE
  target_table TEXT;
BEGIN
  FOREACH target_table IN ARRAY ARRAY['info_user_posts', 'forum_threads']
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', target_table, target_table || '_moderation_status_check');
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', target_table, target_table || '_risk_score_check');
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', target_table, target_table || '_risk_level_check');
    EXECUTE format(
      'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (moderation_status IN (''queued'', ''review_required'', ''auto_published'', ''approved'', ''rejected''))',
      target_table,
      target_table || '_moderation_status_check'
    );
    EXECUTE format(
      'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (risk_score IS NULL OR risk_score BETWEEN 0 AND 100)',
      target_table,
      target_table || '_risk_score_check'
    );
    EXECUTE format(
      'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (risk_level IN (''unknown'', ''low'', ''medium'', ''high''))',
      target_table,
      target_table || '_risk_level_check'
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_social_post_moderation_metadata()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  row_data JSONB := to_jsonb(NEW);
  old_data JSONB;
  field_name TEXT;
BEGIN
  IF auth.role() = 'service_role'
     OR public.is_admin(auth.uid())
     OR public.is_moderator(auth.uid()) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    old_data := to_jsonb(OLD);
    FOREACH field_name IN ARRAY ARRAY[
      'moderation_status', 'risk_score', 'risk_level', 'moderation_reason',
      'moderation_flags', 'auto_approved', 'moderation_checked_at'
    ]
    LOOP
      IF row_data->field_name IS DISTINCT FROM old_data->field_name THEN
        RAISE EXCEPTION 'Moderation fields are managed by the trusted moderation service';
      END IF;
    END LOOP;
  ELSE
    IF row_data->>'moderation_status' IS DISTINCT FROM 'queued'
       OR row_data->>'risk_score' IS NOT NULL
       OR row_data->>'risk_level' IS DISTINCT FROM 'unknown'
       OR row_data->>'moderation_reason' IS NOT NULL
       OR row_data->'moderation_flags' IS DISTINCT FROM '[]'::jsonb
       OR row_data->>'auto_approved' IS DISTINCT FROM 'false'
       OR row_data->>'moderation_checked_at' IS NOT NULL THEN
      RAISE EXCEPTION 'Moderation fields are managed by the trusted moderation service';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS info_user_posts_guard_moderation_metadata ON public.info_user_posts;
CREATE TRIGGER info_user_posts_guard_moderation_metadata
  BEFORE INSERT OR UPDATE ON public.info_user_posts
  FOR EACH ROW EXECUTE FUNCTION public.guard_social_post_moderation_metadata();

DROP TRIGGER IF EXISTS forum_threads_guard_moderation_metadata ON public.forum_threads;
CREATE TRIGGER forum_threads_guard_moderation_metadata
  BEFORE INSERT OR UPDATE ON public.forum_threads
  FOR EACH ROW EXECUTE FUNCTION public.guard_social_post_moderation_metadata();

CREATE INDEX IF NOT EXISTS info_user_posts_moderation_queue_idx
  ON public.info_user_posts (moderation_status, risk_level, created_at ASC)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS forum_threads_moderation_queue_idx
  ON public.forum_threads (moderation_status, risk_level, created_at ASC)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS info_blogs_author_approval_idx
  ON public.info_blogs (created_by, approval_status, created_at DESC);
CREATE INDEX IF NOT EXISTS info_user_posts_author_status_idx
  ON public.info_user_posts (user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS forum_threads_author_status_idx
  ON public.forum_threads (created_by, status, created_at DESC);
CREATE INDEX IF NOT EXISTS info_moderation_reported_user_status_idx
  ON public.info_moderation (reported_user_id, status);

CREATE OR REPLACE FUNCTION public.get_user_posting_context(
  p_user_id UUID,
  p_excluded_table TEXT DEFAULT NULL,
  p_excluded_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  account_created_at TIMESTAMPTZ;
  approved_posts INTEGER;
  rejected_posts INTEGER;
  violations INTEGER;
  recent_submissions INTEGER;
  valid_reports INTEGER;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Trusted moderation service access is required';
  END IF;

  SELECT created_at INTO account_created_at
    FROM public.info_users
   WHERE id = p_user_id;
  IF account_created_at IS NULL THEN
    RAISE EXCEPTION 'Author account age is unavailable';
  END IF;

  WITH approved AS (
    SELECT 'info_blogs'::TEXT AS content_table, id FROM public.info_blogs
     WHERE created_by = p_user_id AND approval_status = 'approved'
    UNION ALL
    SELECT 'info_user_posts'::TEXT, id FROM public.info_user_posts
     WHERE user_id = p_user_id AND status IN ('active', 'published')
    UNION ALL
    SELECT 'forum_threads'::TEXT, id FROM public.forum_threads
     WHERE created_by = p_user_id AND status IN ('active', 'published')
    UNION ALL
    SELECT content_table, content_id FROM public.social_post_moderation_history
     WHERE user_id = p_user_id AND decision = 'auto_published'
  )
  SELECT COUNT(*)::INTEGER INTO approved_posts
    FROM (SELECT DISTINCT content_table, id FROM approved) approved_content;

  SELECT (
    (SELECT COUNT(*) FROM public.blog_moderation_history
      WHERE blog_author_id = p_user_id AND action = 'rejected')
    +
    (SELECT COUNT(*) FROM public.social_post_moderation_history
      WHERE user_id = p_user_id AND decision = 'rejected')
    +
    (SELECT COUNT(*) FROM public.info_user_posts
      WHERE user_id = p_user_id AND status = 'rejected')
    +
    (SELECT COUNT(*) FROM public.forum_threads
      WHERE created_by = p_user_id AND status = 'rejected')
  )::INTEGER INTO rejected_posts;

  SELECT COUNT(*)::INTEGER INTO violations
    FROM public.user_warnings
   WHERE user_id = p_user_id;

  SELECT COUNT(*)::INTEGER INTO recent_submissions
    FROM (
      SELECT id, 'info_blogs'::TEXT AS content_table, created_at
        FROM public.info_blogs WHERE created_by = p_user_id
      UNION ALL
      SELECT id, 'info_user_posts'::TEXT, created_at
        FROM public.info_user_posts WHERE user_id = p_user_id
      UNION ALL
      SELECT id, 'forum_threads'::TEXT, created_at
        FROM public.forum_threads WHERE created_by = p_user_id
    ) submissions
   WHERE created_at >= NOW() - INTERVAL '10 minutes'
     AND NOT (
       content_table = COALESCE(p_excluded_table, '')
       AND id IS NOT DISTINCT FROM p_excluded_id
     );

  SELECT COUNT(DISTINCT id)::INTEGER INTO valid_reports
    FROM public.info_moderation
   WHERE (
       reported_user_id = p_user_id
       AND status = 'resolved'
     )
     OR (
       reported_item_id = p_excluded_id
       AND reported_item_table = p_excluded_table
       AND status IN ('pending', 'reviewing')
     );

  RETURN jsonb_build_object(
    'accountAgeDays', GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - account_created_at)) / 86400)::INTEGER),
    'approvedPosts', approved_posts,
    'rejectedPosts', rejected_posts,
    'violations', violations,
    'recentSubmissions', recent_submissions,
    'validReports', valid_reports
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_user_posting_context(UUID, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_posting_context(UUID, TEXT, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.complete_social_post_moderation(
  p_content_table TEXT,
  p_content_id UUID,
  p_user_id UUID,
  p_risk_score INTEGER,
  p_risk_level TEXT,
  p_flags JSONB,
  p_reason TEXT,
  p_auto_publish BOOLEAN,
  p_details JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  intended_status TEXT := CASE WHEN p_auto_publish THEN 'published' ELSE 'pending' END;
  actual_status TEXT;
  actual_auto_publish BOOLEAN;
  actual_reason TEXT := left(COALESCE(p_reason, ''), 1000);
  moderation_status_value TEXT;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Trusted moderation service access is required';
  END IF;
  IF p_content_table NOT IN ('info_user_posts', 'forum_threads')
     OR p_risk_score IS NULL OR p_risk_score NOT BETWEEN 0 AND 100
     OR p_risk_level IS NULL OR p_risk_level NOT IN ('low', 'medium', 'high')
     OR jsonb_typeof(COALESCE(p_flags, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'Invalid social post moderation result';
  END IF;

  actual_auto_publish := p_auto_publish;
  moderation_status_value := CASE WHEN p_auto_publish THEN 'auto_published' ELSE 'review_required' END;

  IF p_content_table = 'info_user_posts' THEN
    UPDATE public.info_user_posts
       SET status = intended_status,
           moderation_status = moderation_status_value,
           risk_score = p_risk_score,
           risk_level = p_risk_level,
           moderation_reason = actual_reason,
           moderation_flags = p_flags,
           auto_approved = p_auto_publish,
           moderation_checked_at = NOW(),
           updated_at = NOW()
     WHERE id = p_content_id AND user_id = p_user_id
     RETURNING status INTO actual_status;
  ELSE
    UPDATE public.forum_threads
       SET status = intended_status,
           moderation_status = moderation_status_value,
           risk_score = p_risk_score,
           risk_level = p_risk_level,
           moderation_reason = actual_reason,
           moderation_flags = p_flags,
           auto_approved = p_auto_publish,
           moderation_checked_at = NOW(),
           updated_at = NOW()
     WHERE id = p_content_id AND created_by = p_user_id
     RETURNING status INTO actual_status;
  END IF;

  IF actual_status IS NULL THEN
    RETURN jsonb_build_object('completed', FALSE);
  END IF;

  IF p_auto_publish AND actual_status <> intended_status THEN
    actual_auto_publish := FALSE;
    actual_reason := 'Configured profanity filters held this content for moderator review.';
    moderation_status_value := 'review_required';
    IF p_content_table = 'info_user_posts' THEN
      UPDATE public.info_user_posts
         SET moderation_status = moderation_status_value,
             moderation_reason = actual_reason,
             auto_approved = FALSE
       WHERE id = p_content_id AND user_id = p_user_id;
    ELSE
      UPDATE public.forum_threads
         SET moderation_status = moderation_status_value,
             moderation_reason = actual_reason,
             auto_approved = FALSE
       WHERE id = p_content_id AND created_by = p_user_id;
    END IF;
  END IF;

  INSERT INTO public.social_post_moderation_history (
    content_table, content_id, user_id, decision, risk_score, risk_level,
    flags, reason, details
  )
  VALUES (
    p_content_table, p_content_id, p_user_id,
    CASE WHEN actual_auto_publish THEN 'auto_published' ELSE 'review_required' END,
    p_risk_score, p_risk_level, p_flags, actual_reason,
    COALESCE(p_details, '{}'::jsonb)
  );

  RETURN jsonb_build_object(
    'completed', TRUE,
    'status', actual_status,
    'autoPublished', actual_auto_publish,
    'reason', actual_reason
  );
END;
$$;
REVOKE ALL ON FUNCTION public.complete_social_post_moderation(TEXT, UUID, UUID, INTEGER, TEXT, JSONB, TEXT, BOOLEAN, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_social_post_moderation(TEXT, UUID, UUID, INTEGER, TEXT, JSONB, TEXT, BOOLEAN, JSONB)
  TO service_role;

CREATE OR REPLACE FUNCTION public.review_verification_application(
  p_application_id UUID,
  p_reviewer_id UUID,
  p_decision TEXT,
  p_review_notes TEXT,
  p_auto_publish_override BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  application_row public.verification_applications%ROWTYPE;
  next_override BOOLEAN;
  next_verified BOOLEAN;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Trusted moderation service access is required';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected')
     OR char_length(COALESCE(p_review_notes, '')) > 1000
     OR (p_decision = 'rejected' AND btrim(COALESCE(p_review_notes, '')) = '')
     OR NOT EXISTS (
       SELECT 1 FROM public.info_users
        WHERE id = p_reviewer_id
          AND status = 'active'
          AND user_type IN ('admin', 'administrator', 'super_admin', 'moderator')
     ) THEN
    RAISE EXCEPTION 'Invalid verification review';
  END IF;

  SELECT * INTO application_row
    FROM public.verification_applications
   WHERE id = p_application_id
   FOR UPDATE;
  IF NOT FOUND OR application_row.status <> 'pending' THEN
    RETURN jsonb_build_object('completed', FALSE);
  END IF;

  SELECT is_verified, auto_publish_override
    INTO next_verified, next_override
    FROM public.user_trust_profiles
   WHERE user_id = application_row.user_id;
  next_verified := COALESCE(next_verified, FALSE);
  next_override := COALESCE(next_override, FALSE);
  IF p_decision = 'approved' THEN
    next_verified := TRUE;
    next_override := p_auto_publish_override;
  END IF;
  UPDATE public.verification_applications
     SET status = p_decision,
         review_notes = NULLIF(btrim(p_review_notes), ''),
         reviewed_by = p_reviewer_id,
         reviewed_at = NOW()
   WHERE id = p_application_id;

  IF p_decision = 'approved' THEN
    INSERT INTO public.user_trust_profiles (user_id, is_verified, auto_publish_override, updated_by, updated_at)
    VALUES (application_row.user_id, TRUE, next_override, p_reviewer_id, NOW())
    ON CONFLICT (user_id) DO UPDATE
      SET is_verified = TRUE,
          auto_publish_override = EXCLUDED.auto_publish_override,
          updated_by = EXCLUDED.updated_by,
          updated_at = EXCLUDED.updated_at;
  END IF;

  INSERT INTO public.user_trust_audit_log (
    actor_id, user_id, application_id, action, changes
  )
  VALUES (
    p_reviewer_id,
    application_row.user_id,
    application_row.id,
    'verification_application_' || p_decision,
    jsonb_build_object('decision', p_decision, 'is_verified', next_verified, 'auto_publish_override', next_override, 'notes', NULLIF(btrim(p_review_notes), ''))
  );

  RETURN jsonb_build_object(
    'completed', TRUE,
    'applicationId', application_row.id,
    'userId', application_row.user_id,
    'status', p_decision,
    'isVerified', next_verified,
    'autoPublishOverride', next_override
  );
END;
$$;
REVOKE ALL ON FUNCTION public.review_verification_application(UUID, UUID, TEXT, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_verification_application(UUID, UUID, TEXT, TEXT, BOOLEAN)
  TO service_role;

CREATE OR REPLACE FUNCTION public.update_user_trust_profile(
  p_user_id UUID,
  p_actor_id UUID,
  p_is_verified BOOLEAN,
  p_auto_publish_override BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Trusted moderation service access is required';
  END IF;
  IF p_auto_publish_override AND NOT p_is_verified THEN
    RAISE EXCEPTION 'Only verified accounts can receive trusted auto-publishing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.info_users
     WHERE id = p_actor_id
       AND status = 'active'
       AND user_type IN ('admin', 'administrator', 'super_admin', 'moderator')
  ) THEN
    RAISE EXCEPTION 'An active moderator is required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.info_users WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'User account not found';
  END IF;

  INSERT INTO public.user_trust_profiles (
    user_id, is_verified, auto_publish_override, updated_by, updated_at
  )
  VALUES (p_user_id, p_is_verified, p_auto_publish_override, p_actor_id, NOW())
  ON CONFLICT (user_id) DO UPDATE
    SET is_verified = EXCLUDED.is_verified,
        auto_publish_override = EXCLUDED.auto_publish_override,
        updated_by = EXCLUDED.updated_by,
        updated_at = EXCLUDED.updated_at;

  INSERT INTO public.user_trust_audit_log (actor_id, user_id, action, changes)
  VALUES (
    p_actor_id,
    p_user_id,
    'trust_profile_updated',
    jsonb_build_object('is_verified', p_is_verified, 'auto_publish_override', p_auto_publish_override)
  );

  RETURN jsonb_build_object(
    'userId', p_user_id,
    'isVerified', p_is_verified,
    'autoPublishOverride', p_auto_publish_override
  );
END;
$$;
REVOKE ALL ON FUNCTION public.update_user_trust_profile(UUID, UUID, BOOLEAN, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_user_trust_profile(UUID, UUID, BOOLEAN, BOOLEAN)
  TO service_role;

CREATE OR REPLACE FUNCTION public.complete_blog_moderation(
  p_blog_id UUID,
  p_risk_score INTEGER,
  p_risk_level TEXT,
  p_flags JSONB,
  p_reason TEXT,
  p_auto_publish BOOLEAN DEFAULT FALSE,
  p_check_failed BOOLEAN DEFAULT FALSE,
  p_details JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  blog_row public.info_blogs%ROWTYPE;
  next_moderation_status TEXT;
  published BOOLEAN := FALSE;
  notification_title TEXT;
  notification_message TEXT;
  actual_reason TEXT := NULLIF(BTRIM(p_reason), '');
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Trusted moderation service access is required';
  END IF;
  IF p_risk_score IS NULL OR p_risk_score NOT BETWEEN 0 AND 100
     OR p_risk_level NOT IN ('low', 'medium', 'high')
     OR jsonb_typeof(COALESCE(p_flags, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'Invalid moderation result';
  END IF;

  SELECT * INTO blog_row
    FROM public.info_blogs
   WHERE id = p_blog_id
   FOR UPDATE;
  IF NOT FOUND OR blog_row.approval_status <> 'pending'
     OR blog_row.moderation_status <> 'processing' THEN
    RETURN jsonb_build_object('completed', FALSE, 'auto_published', FALSE);
  END IF;

  published := p_auto_publish AND NOT p_check_failed AND p_risk_level = 'low' AND p_risk_score < 30;
  next_moderation_status := CASE
    WHEN p_check_failed THEN 'failed'
    WHEN published THEN 'auto_published'
    ELSE 'review_required'
  END;

  UPDATE public.info_blogs
     SET moderation_status = next_moderation_status,
         risk_score = p_risk_score,
         risk_level = p_risk_level,
         moderation_flags = COALESCE(p_flags, '[]'::jsonb),
         moderation_reason = actual_reason,
         auto_approved = published,
         approval_status = CASE WHEN published THEN 'approved' ELSE 'pending' END,
         status = CASE WHEN published THEN 'published' ELSE 'draft' END,
         published_at = CASE WHEN published THEN NOW() ELSE NULL END,
         moderation_checked_at = NOW(),
         updated_at = NOW()
   WHERE id = p_blog_id
   RETURNING * INTO blog_row;

  IF published
     AND (blog_row.approval_status <> 'approved' OR blog_row.status <> 'published') THEN
    published := FALSE;
    next_moderation_status := 'review_required';
    actual_reason := 'Configured profanity filters held this content for moderator review.';
    UPDATE public.info_blogs
       SET moderation_status = next_moderation_status,
           moderation_reason = actual_reason,
           auto_approved = FALSE,
           approval_status = 'pending',
           status = 'draft',
           published_at = NULL,
           updated_at = NOW()
     WHERE id = p_blog_id
     RETURNING * INTO blog_row;
  END IF;

  INSERT INTO public.blog_moderation_logs (
    blog_id, blog_title, blog_author_id, action, risk_score, risk_level, flags, reason, details
  )
  VALUES (
    blog_row.id,
    blog_row.title,
    blog_row.created_by,
    CASE WHEN p_check_failed THEN 'check_failed' WHEN published THEN 'auto_published' ELSE 'queued_for_review' END,
    p_risk_score,
    p_risk_level,
    COALESCE(p_flags, '[]'::jsonb),
    actual_reason,
    COALESCE(p_details, '{}'::jsonb)
  );

  IF blog_row.created_by IS NOT NULL THEN
    notification_title := CASE
      WHEN published THEN 'Story published automatically'
      WHEN p_check_failed THEN 'Story held for safety review'
      ELSE 'Story awaiting administrator review'
    END;
    notification_message := CASE
      WHEN published THEN format('Your story "%s" passed automated checks and is now published.', blog_row.title)
      WHEN p_check_failed THEN format('Your story "%s" is saved and will remain unpublished until a moderator reviews it.', blog_row.title)
      ELSE format('Your story "%s" is saved and awaiting administrator review.', blog_row.title)
    END;
    INSERT INTO public.info_notifications (user_id, title, message, type, is_read, created_at, updated_at)
    VALUES (
      blog_row.created_by,
      notification_title,
      notification_message,
      CASE WHEN published THEN 'success' ELSE 'warning' END,
      FALSE,
      NOW(),
      NOW()
    );
  END IF;

  IF NOT published THEN
    INSERT INTO public.info_notifications (user_id, title, message, type, link, actor_id, is_read, created_at, updated_at)
    SELECT
      staff.id,
      CASE WHEN p_check_failed THEN 'Moderation check needs attention' ELSE 'Post awaiting priority review' END,
      format('A blog submission requires review (risk %s/100, %s): %s', p_risk_score, p_risk_level, blog_row.title),
      'moderation',
      '/info/admin/blogs?status=priority',
      blog_row.created_by,
      FALSE,
      NOW(),
      NOW()
    FROM public.info_users AS staff
    WHERE staff.user_type IN ('admin', 'moderator')
      AND staff.status = 'active';
  END IF;

  RETURN jsonb_build_object(
    'completed', TRUE,
    'auto_published', published,
    'blog_id', blog_row.id,
    'created_by', blog_row.created_by,
    'title', blog_row.title,
    'moderation_status', blog_row.moderation_status,
    'approval_status', blog_row.approval_status,
    'risk_score', blog_row.risk_score,
    'risk_level', blog_row.risk_level,
    'moderation_reason', blog_row.moderation_reason,
    'moderation_flags', blog_row.moderation_flags,
    'auto_approved', blog_row.auto_approved,
    'published_at', blog_row.published_at
  );
END;
$$;
REVOKE ALL ON FUNCTION public.complete_blog_moderation(UUID, INTEGER, TEXT, JSONB, TEXT, BOOLEAN, BOOLEAN, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_blog_moderation(UUID, INTEGER, TEXT, JSONB, TEXT, BOOLEAN, BOOLEAN, JSONB)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
