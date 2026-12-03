BEGIN;

CREATE TABLE IF NOT EXISTS public.admin_dashboard_spotlight (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  show_place BOOLEAN NOT NULL DEFAULT TRUE,
  place_id UUID REFERENCES public.info_tourist_spots(id) ON DELETE SET NULL,
  show_event BOOLEAN NOT NULL DEFAULT TRUE,
  event_id UUID REFERENCES public.info_events(id) ON DELETE SET NULL,
  show_blog BOOLEAN NOT NULL DEFAULT TRUE,
  blog_id UUID REFERENCES public.info_blogs(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.info_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.admin_dashboard_spotlight ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_dashboard_spotlight FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.admin_dashboard_spotlight TO service_role;

INSERT INTO public.admin_dashboard_spotlight (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

COMMIT;
