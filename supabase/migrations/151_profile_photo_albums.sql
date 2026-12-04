BEGIN;

CREATE TABLE IF NOT EXISTS public.user_photo_albums (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.info_users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  photos JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(photos) = 'array'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS user_photo_albums_user_created_idx
  ON public.user_photo_albums (user_id, created_at DESC);

ALTER TABLE public.user_photo_albums ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_photo_albums FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.user_photo_albums TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
