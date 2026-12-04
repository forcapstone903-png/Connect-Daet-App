BEGIN;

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
      SELECT id, 'info_blogs'::TEXT AS content_table, submitted_at AS submitted_at
        FROM public.info_blogs
       WHERE created_by = p_user_id
         AND approval_status IS DISTINCT FROM 'draft'
         AND submitted_at IS NOT NULL
      UNION ALL
      SELECT id, 'info_user_posts'::TEXT, created_at
        FROM public.info_user_posts
       WHERE user_id = p_user_id AND status <> 'draft'
      UNION ALL
      SELECT id, 'forum_threads'::TEXT, created_at
        FROM public.forum_threads
       WHERE created_by = p_user_id AND status <> 'draft'
    ) submissions
   WHERE submitted_at >= NOW() - INTERVAL '10 minutes'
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
GRANT EXECUTE ON FUNCTION public.get_user_posting_context(UUID, TEXT, UUID)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
