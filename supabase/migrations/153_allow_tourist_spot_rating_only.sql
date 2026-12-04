BEGIN;

ALTER TABLE public.attraction_ratings
  DROP CONSTRAINT IF EXISTS attraction_ratings_tourist_spot_review_not_empty;

ALTER TABLE public.attraction_ratings
  ADD CONSTRAINT attraction_ratings_tourist_spot_review_not_empty
  CHECK (
    attraction_type <> 'tourist_spot'
    OR rating IS NOT NULL
    OR COALESCE(NULLIF(BTRIM(review_text), '') IS NOT NULL, FALSE)
  ) NOT VALID;

COMMIT;
 