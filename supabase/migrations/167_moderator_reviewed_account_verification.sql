BEGIN;

REVOKE ALL ON FUNCTION public.complete_user_verification(UUID)
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
