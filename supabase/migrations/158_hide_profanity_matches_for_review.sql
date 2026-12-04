BEGIN;

CREATE OR REPLACE FUNCTION public.match_configured_profanity(p_content TEXT)
RETURNS TEXT[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  setting_value JSONB;
  terms JSONB;
  term TEXT;
  term_token TEXT;
  normalized_term TEXT;
  term_tokens TEXT[];
  normalized_term_tokens TEXT[];
  matched_terms TEXT[] := ARRAY[]::TEXT[];
  content_tokens TEXT[];
  punctuation_separated_tokens TEXT[];
BEGIN
  SELECT value INTO setting_value
    FROM public.admin_app_settings
   WHERE id = 'moderation';

  terms := setting_value->'profanityTerms';
  IF COALESCE(jsonb_typeof(terms), '') <> 'array' THEN
    RETURN matched_terms;
  END IF;

  content_tokens := regexp_split_to_array(COALESCE(p_content, ''), '[[:space:]]+');
  punctuation_separated_tokens := regexp_split_to_array(
    COALESCE(p_content, ''),
    '[^[:alnum:]_]+'
  );

  FOR term IN
    SELECT value
      FROM jsonb_array_elements_text(terms) AS configured(value)
  LOOP
    IF term IS NULL OR btrim(term) = '' THEN
      CONTINUE;
    END IF;

    term_tokens := regexp_split_to_array(btrim(term), '[[:space:]]+');
    normalized_term_tokens := ARRAY[]::TEXT[];
    FOREACH term_token IN ARRAY term_tokens
    LOOP
      normalized_term := public.normalize_profanity_word(term_token);
      IF normalized_term <> '' THEN
        normalized_term_tokens := array_append(normalized_term_tokens, normalized_term);
      END IF;
    END LOOP;

    IF cardinality(normalized_term_tokens) = 0 THEN
      CONTINUE;
    END IF;

    IF public.profanity_phrase_matches(normalized_term_tokens, content_tokens)
       OR public.profanity_phrase_matches(normalized_term_tokens, punctuation_separated_tokens) THEN
      matched_terms := array_append(
        matched_terms,
        array_to_string(normalized_term_tokens, ' ')
      );
    END IF;
  END LOOP;

  RETURN matched_terms;
END;
$$;

REVOKE ALL ON FUNCTION public.match_configured_profanity(TEXT)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.hold_content_with_profanity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  row_data JSONB := to_jsonb(NEW);
  owner_id UUID;
  content_text TEXT;
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  owner_id := COALESCE(
    NULLIF(row_data->>'created_by', '')::UUID,
    NULLIF(row_data->>'user_id', '')::UUID
  );
  IF owner_id IS NULL THEN
    RETURN NEW;
  END IF;

  content_text := concat_ws(
    ' ',
    row_data->>'title',
    row_data->>'excerpt',
    row_data->>'content',
    row_data->>'body'
  );
  IF cardinality(public.match_configured_profanity(content_text)) = 0 THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'info_blogs' THEN
    NEW.status := 'draft';
    NEW.approval_status := 'pending';
    NEW.published_at := NULL;
  ELSIF TG_TABLE_NAME = 'info_user_posts' THEN
    NEW.status := 'flagged';
  ELSIF TG_TABLE_NAME = 'forum_threads' THEN
    NEW.status := 'archived';
  ELSIF TG_TABLE_NAME = 'forum_replies' THEN
    NEW.status := 'hidden';
  ELSIF TG_TABLE_NAME = 'content_comments' THEN
    NEW.status := CASE WHEN row_data->>'content_type' = 'blog' THEN 'deleted' ELSE 'hidden' END;
  ELSIF TG_TABLE_NAME = 'info_comments' THEN
    NEW.status := 'rejected';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.flag_content_with_profanity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  row_data JSONB := to_jsonb(NEW);
  previous_data JSONB;
  owner_id UUID;
  content_text TEXT;
  matched_terms TEXT[];
  report_id UUID;
  content_label TEXT;
  author_link TEXT;
  moderation_link TEXT;
  notification_time TIMESTAMPTZ := NOW();
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    previous_data := to_jsonb(OLD);
    IF current_setting('app.profanity_backfill', TRUE) IS DISTINCT FROM 'true'
       AND COALESCE(previous_data->>'title', '') = COALESCE(row_data->>'title', '')
       AND COALESCE(previous_data->>'excerpt', '') = COALESCE(row_data->>'excerpt', '')
       AND COALESCE(previous_data->>'content', '') = COALESCE(row_data->>'content', '')
       AND COALESCE(previous_data->>'body', '') = COALESCE(row_data->>'body', '') THEN
      RETURN NEW;
    END IF;
  END IF;

  owner_id := COALESCE(
    NULLIF(row_data->>'created_by', '')::UUID,
    NULLIF(row_data->>'user_id', '')::UUID
  );
  IF owner_id IS NULL THEN
    RETURN NEW;
  END IF;

  content_text := concat_ws(
    ' ',
    row_data->>'title',
    row_data->>'excerpt',
    row_data->>'content',
    row_data->>'body'
  );
  matched_terms := public.match_configured_profanity(content_text);
  IF cardinality(matched_terms) = 0 THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.info_moderation (
    report_type,
    reason,
    description,
    severity,
    reported_by,
    reported_user_id,
    reported_item_id,
    reported_item_table,
    status
  )
  VALUES (
    'profanity',
    'Automatic profanity filter match',
    'Matched configured terms: ' || array_to_string(matched_terms, ', '),
    'medium',
    NULL,
    owner_id,
    NULLIF(row_data->>'id', '')::UUID,
    TG_TABLE_NAME,
    'pending'
  )
  ON CONFLICT (reported_item_table, reported_item_id)
    WHERE report_type = 'profanity'
      AND status IN ('pending', 'reviewing')
      AND reported_item_id IS NOT NULL
  DO NOTHING
  RETURNING id INTO report_id;

  IF report_id IS NULL THEN
    SELECT id INTO report_id
      FROM public.info_moderation
     WHERE report_type = 'profanity'
       AND reported_item_table = TG_TABLE_NAME
       AND reported_item_id = NULLIF(row_data->>'id', '')::UUID
       AND status IN ('pending', 'reviewing')
     ORDER BY created_at DESC
     LIMIT 1;
    IF report_id IS NULL THEN
      RETURN NEW;
    END IF;
  END IF;

  content_label := CASE TG_TABLE_NAME
    WHEN 'info_blogs' THEN 'blog post'
    WHEN 'info_user_posts' THEN 'community post'
    WHEN 'forum_threads' THEN 'forum discussion'
    WHEN 'forum_replies' THEN 'forum reply'
    WHEN 'content_comments' THEN 'comment'
    WHEN 'info_comments' THEN 'blog comment'
    ELSE 'content'
  END;

  author_link := CASE TG_TABLE_NAME
    WHEN 'info_blogs' THEN format('/info/user/blogs/%s', row_data->>'id')
    WHEN 'info_user_posts' THEN format('/info/user/posts/%s', row_data->>'id')
    WHEN 'forum_threads' THEN format('/info/user/forums/%s', row_data->>'id')
    WHEN 'forum_replies' THEN format('/info/user/forums/%s#reply-%s', row_data->>'thread_id', row_data->>'id')
    WHEN 'info_comments' THEN format('/info/user/blogs/%s#comment-%s', row_data->>'blog_id', row_data->>'id')
    WHEN 'content_comments' THEN CASE row_data->>'content_type'
      WHEN 'blog' THEN format('/info/user/blogs/%s#comment-%s', row_data->>'content_id', row_data->>'id')
      WHEN 'event' THEN format('/info/user/events/%s#comment-%s', row_data->>'content_id', row_data->>'id')
      WHEN 'forum_thread' THEN format('/info/user/forums/%s#comment-%s', row_data->>'content_id', row_data->>'id')
      WHEN 'user_post' THEN format('/info/user/posts/%s#comment-%s', row_data->>'content_id', row_data->>'id')
      ELSE '/info/user/dashboard'
    END
    ELSE '/info/user/dashboard'
  END;

  INSERT INTO public.info_notifications (
    user_id,
    title,
    message,
    type,
    is_read,
    created_at,
    updated_at,
    link,
    actor_id
  )
  SELECT
    owner_id,
    'Your content was hidden for review',
    format(
      'Your %s was taken down and sent to moderators for review because it matched a configured profanity filter.',
      content_label
    ),
    'moderation',
    FALSE,
    notification_time,
    notification_time,
    author_link,
    NULL
  WHERE NOT EXISTS (
    SELECT 1
      FROM public.info_notifications
     WHERE user_id = owner_id
       AND title = 'Your content was hidden for review'
       AND type = 'moderation'
       AND link = author_link
  );

  moderation_link := format('/info/admin/moderation?report=%s', report_id);
  INSERT INTO public.info_notifications (
    user_id,
    title,
    message,
    type,
    is_read,
    created_at,
    updated_at,
    link,
    actor_id
  )
  SELECT
    staff.id,
    'Profanity filter match needs review',
    format('A %s matched the profanity filter and was hidden from public view.', content_label),
    'moderation',
    FALSE,
    notification_time,
    notification_time,
    moderation_link,
    NULL
  FROM public.info_users AS staff
  WHERE staff.user_type IN ('admin', 'administrator', 'moderator')
    AND staff.status = 'active'
    AND staff.id <> owner_id
    AND NOT EXISTS (
      SELECT 1
        FROM public.info_notifications AS existing_notification
       WHERE existing_notification.user_id = staff.id
         AND existing_notification.title = 'Profanity filter match needs review'
         AND existing_notification.type = 'moderation'
         AND existing_notification.link = moderation_link
    );

  RETURN NEW;
END;
$$;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'info_blogs',
    'info_user_posts',
    'forum_threads',
    'forum_replies',
    'content_comments',
    'info_comments'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS tr_zz_hold_content_with_profanity ON public.%I', table_name);
    EXECUTE format(
      'CREATE TRIGGER tr_zz_hold_content_with_profanity BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.hold_content_with_profanity()',
      table_name
    );
    EXECUTE format('DROP TRIGGER IF EXISTS tr_flag_profanity_content ON public.%I', table_name);
    EXECUTE format(
      'CREATE TRIGGER tr_flag_profanity_content AFTER INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.flag_content_with_profanity()',
      table_name
    );
  END LOOP;
END;
$$;

SELECT set_config('app.profanity_backfill', 'true', TRUE);

UPDATE public.info_blogs AS item
   SET status = item.status
 WHERE item.status = 'published'
   AND item.approval_status = 'approved'
   AND cardinality(public.match_configured_profanity(concat_ws(
     ' ',
     item.title,
     item.excerpt,
     item.content
   ))) > 0;

UPDATE public.info_user_posts AS item
   SET status = item.status
 WHERE item.status IN ('published', 'pending')
   AND cardinality(public.match_configured_profanity(concat_ws(
     ' ',
     item.title,
     item.content
   ))) > 0;

UPDATE public.forum_threads AS item
   SET status = item.status
 WHERE item.status IN ('published', 'pending')
   AND cardinality(public.match_configured_profanity(concat_ws(
     ' ',
     item.title,
     item.content
   ))) > 0;

UPDATE public.forum_replies AS item
   SET status = item.status
 WHERE item.status IN ('active', 'pending')
   AND cardinality(public.match_configured_profanity(item.content)) > 0;

UPDATE public.info_comments AS item
   SET status = item.status
 WHERE item.status IN ('approved', 'pending')
   AND cardinality(public.match_configured_profanity(item.content)) > 0;

UPDATE public.content_comments AS item
   SET status = item.status
 WHERE item.status IN ('active', 'pending')
   AND cardinality(public.match_configured_profanity(item.body)) > 0;

SELECT set_config('app.profanity_backfill', 'false', TRUE);

COMMIT;
