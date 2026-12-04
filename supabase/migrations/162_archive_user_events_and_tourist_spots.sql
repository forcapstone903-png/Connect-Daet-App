BEGIN;

ALTER TABLE public.info_events
  DROP CONSTRAINT IF EXISTS info_events_status_check;
ALTER TABLE public.info_events
  ADD CONSTRAINT info_events_status_check
  CHECK (status IN ('draft', 'published', 'cancelled', 'completed', 'archived'));

ALTER TABLE public.info_tourist_spots
  DROP CONSTRAINT IF EXISTS info_tourist_spots_status_check;
ALTER TABLE public.info_tourist_spots
  ADD CONSTRAINT info_tourist_spots_status_check
  CHECK (status IN ('active', 'inactive', 'maintenance', 'closed', 'archived'));

COMMIT;
