BEGIN;

CREATE TABLE IF NOT EXISTS public.blog_reading_awards (
  user_id UUID NOT NULL REFERENCES public.info_users(id) ON DELETE CASCADE,
  blog_id UUID NOT NULL REFERENCES public.info_blogs(id) ON DELETE CASCADE,
  awarded_at TIMESTAMPTZ NOT NULL,
  points_awarded NUMERIC(12, 2) NOT NULL CHECK (points_awarded >= 0),
  PRIMARY KEY (user_id, blog_id)
);

ALTER TABLE public.blog_reading_awards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.blog_reading_awards FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.blog_reading_awards TO service_role;

INSERT INTO public.blog_reading_awards (user_id, blog_id, awarded_at, points_awarded)
SELECT DISTINCT ON (user_id, blog_id)
       user_id, blog_id, awarded_at, points_awarded
  FROM public.blog_reading_progress
 WHERE awarded_at IS NOT NULL
 ORDER BY user_id, blog_id, awarded_at, reward_day
ON CONFLICT (user_id, blog_id) DO NOTHING;

ALTER FUNCTION public.record_blog_reading_section(UUID, UUID, TEXT, INTEGER, INTEGER, TEXT)
  RENAME TO record_blog_reading_section_before_once_per_blog;

REVOKE ALL ON FUNCTION public.record_blog_reading_section_before_once_per_blog(UUID, UUID, TEXT, INTEGER, INTEGER, TEXT)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.record_blog_reading_section(
  p_user_id UUID,
  p_blog_id UUID,
  p_action TEXT,
  p_section_index INTEGER,
  p_total_sections INTEGER,
  p_content_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  existing_points NUMERIC(12, 2);
  current_points NUMERIC(12, 2);
  daily_awards INTEGER := 0;
  daily_limit INTEGER := 5;
  result JSONB;
  reward_day_value DATE := timezone('utc', NOW())::DATE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'This function is only available to the rewards service.';
  END IF;

  IF p_user_id IS NULL
     OR p_blog_id IS NULL
     OR p_action IS NULL
     OR p_action NOT IN ('start', 'cancel', 'complete')
     OR p_section_index IS NULL
     OR p_section_index < 0
     OR p_total_sections IS NULL
     OR p_total_sections < 1
     OR p_total_sections > 5000
     OR p_section_index >= p_total_sections
     OR p_content_hash IS NULL
     OR p_content_hash !~ '^[0-9a-f]{64}$'
  THEN
    RETURN jsonb_build_object('success', FALSE, 'code', 'invalid_progress');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_user_id::TEXT), hashtext(p_blog_id::TEXT));

  SELECT points_awarded
    INTO existing_points
    FROM public.blog_reading_awards
   WHERE user_id = p_user_id
     AND blog_id = p_blog_id;

  IF FOUND THEN
    SELECT COUNT(*)::INTEGER
      INTO daily_awards
      FROM public.blog_reading_progress
     WHERE user_id = p_user_id
       AND reward_day = reward_day_value
       AND awarded_at IS NOT NULL;

    SELECT COALESCE(NULLIF(value->'blog_reading'->>'daily_limit', '')::INTEGER, 5)
      INTO daily_limit
      FROM public.admin_app_settings
     WHERE id = 'rewards';
    daily_limit := COALESCE(daily_limit, 5);

    SELECT points
      INTO current_points
      FROM public.info_users
     WHERE id = p_user_id;

    RETURN jsonb_build_object(
      'success', TRUE,
      'awarded', FALSE,
      'already_awarded', TRUE,
      'newly_awarded', FALSE,
      'points_awarded', existing_points,
      'total_points', COALESCE(current_points, 0),
      'daily_awards', daily_awards,
      'daily_limit', daily_limit
    );
  END IF;

  result := public.record_blog_reading_section_before_once_per_blog(
    p_user_id,
    p_blog_id,
    p_action,
    p_section_index,
    p_total_sections,
    p_content_hash
  );

  IF COALESCE((result->>'success')::BOOLEAN, FALSE)
     AND COALESCE((result->>'awarded')::BOOLEAN, FALSE)
  THEN
    INSERT INTO public.blog_reading_awards (user_id, blog_id, awarded_at, points_awarded)
    VALUES (p_user_id, p_blog_id, NOW(), COALESCE((result->>'points_awarded')::NUMERIC, 0));

    SELECT points
      INTO current_points
      FROM public.info_users
     WHERE id = p_user_id;

    RETURN result || jsonb_build_object(
      'already_awarded', TRUE,
      'newly_awarded', TRUE,
      'total_points', COALESCE(current_points, 0)
    );
  END IF;

  RETURN result || jsonb_build_object(
    'already_awarded', FALSE,
    'newly_awarded', FALSE
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_blog_reading_section(UUID, UUID, TEXT, INTEGER, INTEGER, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_blog_reading_section(UUID, UUID, TEXT, INTEGER, INTEGER, TEXT)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
