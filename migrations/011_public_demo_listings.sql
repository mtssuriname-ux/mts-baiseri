ALTER TABLE public.discovery_test_listings
  ADD COLUMN IF NOT EXISTS public_demo boolean NOT NULL DEFAULT false;
