BEGIN;

UPDATE public.admin_app_settings
   SET value = jsonb_set(
     COALESCE(value, '{}'::jsonb),
     '{blog_reading}',
     '{"enabled":true,"points":10,"completion_percent":75,"daily_limit":5,"section_dwell_seconds":2}'::jsonb,
     TRUE
   )
 WHERE id = 'rewards'
   AND NOT (COALESCE(value, '{}'::jsonb) ? 'blog_reading');

CREATE TABLE IF NOT EXISTS public.blog_reading_progress (
  user_id UUID NOT NULL REFERENCES public.info_users(id) ON DELETE CASCADE,
  blog_id UUID NOT NULL REFERENCES public.info_blogs(id) ON DELETE CASCADE,
  reward_day DATE NOT NULL,
  total_sections INTEGER NOT NULL CHECK (total_sections BETWEEN 1 AND 5000),
  content_hash TEXT NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  awarded_at TIMESTAMPTZ,
  points_awarded NUMERIC(12, 2) NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, blog_id, reward_day)
);

CREATE INDEX IF NOT EXISTS idx_blog_reading_progress_daily_awards
  ON public.blog_reading_progress (user_id, reward_day)
  WHERE awarded_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.blog_reading_sections (
  user_id UUID NOT NULL,
  blog_id UUID NOT NULL,
  reward_day DATE NOT NULL,
  section_index INTEGER NOT NULL CHECK (section_index >= 0),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, blog_id, reward_day, section_index),
  FOREIGN KEY (user_id, blog_id, reward_day)
    REFERENCES public.blog_reading_progress(user_id, blog_id, reward_day)
    ON DELETE CASCADE
);

ALTER TABLE public.blog_reading_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_reading_sections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.blog_reading_progress, public.blog_reading_sections
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.blog_reading_progress, public.blog_reading_sections
  TO service_role;

CREATE OR REPLACE FUNCTION public.record_blog_reading_section(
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
  reading_settings JSONB;
  reward_day_value DATE := timezone('utc', NOW())::DATE;
  dwell_seconds_value INTEGER;
  completion_percent_value INTEGER;
  daily_limit_value INTEGER;
  points_value NUMERIC(12, 2);
  completed_sections INTEGER := 0;
  daily_awards INTEGER := 0;
  section_started_at TIMESTAMPTZ;
  section_completed_at TIMESTAMPTZ;
  progress_content_hash TEXT;
  progress_total_sections INTEGER;
  progress_awarded_points NUMERIC(12, 2);
  progress_awarded_at TIMESTAMPTZ;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'This function is only available to the rewards service.';
  END IF;

  IF p_action NOT IN ('start', 'cancel', 'complete')
     OR p_section_index < 0
     OR p_total_sections < 1
     OR p_total_sections > 5000
     OR p_section_index >= p_total_sections
     OR p_content_hash IS NULL
     OR p_content_hash !~ '^[0-9a-f]{64}$'
  THEN
    RETURN jsonb_build_object('success', FALSE, 'code', 'invalid_progress');
  END IF;

  PERFORM 1
    FROM public.info_blogs
   WHERE id = p_blog_id
     AND status = 'published'
     AND approval_status = 'approved'
     AND (published_at IS NULL OR published_at <= NOW());
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', FALSE, 'code', 'blog_unavailable');
  END IF;

  SELECT value->'blog_reading'
    INTO reading_settings
    FROM public.admin_app_settings
   WHERE id = 'rewards';

  IF COALESCE((reading_settings->>'enabled')::BOOLEAN, FALSE) IS NOT TRUE THEN
    RETURN jsonb_build_object('success', FALSE, 'code', 'reading_rewards_disabled');
  END IF;

  points_value := COALESCE(NULLIF(reading_settings->>'points', '')::NUMERIC, 0);
  completion_percent_value := COALESCE(NULLIF(reading_settings->>'completion_percent', '')::INTEGER, 75);
  daily_limit_value := COALESCE(NULLIF(reading_settings->>'daily_limit', '')::INTEGER, 5);
  dwell_seconds_value := COALESCE(NULLIF(reading_settings->>'section_dwell_seconds', '')::INTEGER, 2);
  IF points_value <= 0 THEN
    RETURN jsonb_build_object('success', FALSE, 'code', 'reading_rewards_disabled');
  END IF;
  IF points_value > 1000
     OR completion_percent_value < 1 OR completion_percent_value > 100
     OR daily_limit_value < 1 OR daily_limit_value > 50
     OR dwell_seconds_value < 1 OR dwell_seconds_value > 60
  THEN
    RETURN jsonb_build_object('success', FALSE, 'code', 'invalid_reward_settings');
  END IF;

  INSERT INTO public.blog_reading_progress (user_id, blog_id, reward_day, total_sections, content_hash)
  VALUES (p_user_id, p_blog_id, reward_day_value, p_total_sections, p_content_hash)
  ON CONFLICT (user_id, blog_id, reward_day) DO NOTHING;

  SELECT total_sections, content_hash, awarded_at, points_awarded
    INTO progress_total_sections, progress_content_hash, progress_awarded_at, progress_awarded_points
    FROM public.blog_reading_progress
   WHERE user_id = p_user_id
     AND blog_id = p_blog_id
     AND reward_day = reward_day_value
   FOR UPDATE;

  IF progress_total_sections <> p_total_sections OR progress_content_hash <> p_content_hash THEN
    DELETE FROM public.blog_reading_sections
     WHERE user_id = p_user_id
       AND blog_id = p_blog_id
       AND reward_day = reward_day_value;
    UPDATE public.blog_reading_progress
       SET total_sections = p_total_sections,
           content_hash = p_content_hash
     WHERE user_id = p_user_id
       AND blog_id = p_blog_id
       AND reward_day = reward_day_value;
    progress_total_sections := p_total_sections;
  END IF;

  IF p_action = 'start' THEN
    INSERT INTO public.blog_reading_sections AS current_section (
      user_id, blog_id, reward_day, section_index, started_at
    ) VALUES (
      p_user_id, p_blog_id, reward_day_value, p_section_index, NOW()
    )
    ON CONFLICT (user_id, blog_id, reward_day, section_index)
    DO UPDATE SET started_at = NOW()
      WHERE current_section.completed_at IS NULL;
  ELSIF p_action = 'cancel' THEN
    UPDATE public.blog_reading_sections
       SET started_at = NULL
     WHERE user_id = p_user_id
       AND blog_id = p_blog_id
       AND reward_day = reward_day_value
       AND section_index = p_section_index
       AND completed_at IS NULL;
  ELSE
    SELECT started_at, completed_at
      INTO section_started_at, section_completed_at
      FROM public.blog_reading_sections
     WHERE user_id = p_user_id
       AND blog_id = p_blog_id
       AND reward_day = reward_day_value
       AND section_index = p_section_index
     FOR UPDATE;

    IF NOT FOUND OR section_started_at IS NULL THEN
      RETURN jsonb_build_object('success', FALSE, 'code', 'section_not_started');
    END IF;
    IF section_completed_at IS NULL AND section_started_at > NOW() - make_interval(secs => dwell_seconds_value) THEN
      RETURN jsonb_build_object('success', FALSE, 'code', 'section_dwell_incomplete');
    END IF;

    UPDATE public.blog_reading_sections
       SET completed_at = COALESCE(completed_at, NOW())
     WHERE user_id = p_user_id
       AND blog_id = p_blog_id
       AND reward_day = reward_day_value
       AND section_index = p_section_index;
  END IF;

  SELECT COUNT(*)::INTEGER
    INTO completed_sections
    FROM public.blog_reading_sections
   WHERE user_id = p_user_id
     AND blog_id = p_blog_id
     AND reward_day = reward_day_value
     AND completed_at IS NOT NULL;

  IF progress_awarded_at IS NULL
     AND completed_sections * 100 >= p_total_sections * completion_percent_value
  THEN
    PERFORM pg_advisory_xact_lock(hashtext(p_user_id::TEXT), hashtext(reward_day_value::TEXT));

    SELECT COUNT(*)::INTEGER
      INTO daily_awards
      FROM public.blog_reading_progress
     WHERE user_id = p_user_id
       AND reward_day = reward_day_value
       AND awarded_at IS NOT NULL;

    IF daily_awards < daily_limit_value THEN
      UPDATE public.info_users
         SET points = COALESCE(points, 0) + points_value,
             updated_at = NOW()
       WHERE id = p_user_id;

      INSERT INTO public.user_points (user_id, points, reason, source)
      VALUES (p_user_id, points_value, 'Blog reading reward', 'blog_reading');

      INSERT INTO public.reward_history (user_id, subsystem_source, points_earned, description)
      VALUES (p_user_id, 'blog_reading', points_value, 'Earned for reading a published blog');

      UPDATE public.blog_reading_progress
         SET awarded_at = NOW(),
             points_awarded = points_value
       WHERE user_id = p_user_id
         AND blog_id = p_blog_id
         AND reward_day = reward_day_value;

      progress_awarded_at := NOW();
      progress_awarded_points := points_value;
    END IF;
  END IF;

  SELECT COUNT(*)::INTEGER
    INTO daily_awards
    FROM public.blog_reading_progress
   WHERE user_id = p_user_id
     AND reward_day = reward_day_value
     AND awarded_at IS NOT NULL;

  RETURN jsonb_build_object(
    'success', TRUE,
    'completed_sections', completed_sections,
    'total_sections', progress_total_sections,
    'progress_percent', LEAST(100, FLOOR(completed_sections * 100.0 / progress_total_sections)),
    'awarded', progress_awarded_at IS NOT NULL,
    'points_awarded', COALESCE(progress_awarded_points, 0),
    'daily_awards', daily_awards,
    'daily_limit', daily_limit_value
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_blog_reading_section(UUID, UUID, TEXT, INTEGER, INTEGER, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_blog_reading_section(UUID, UUID, TEXT, INTEGER, INTEGER, TEXT)
  TO service_role;

COMMIT;
