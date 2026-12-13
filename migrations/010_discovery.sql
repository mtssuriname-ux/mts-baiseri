CREATE INDEX IF NOT EXISTS listings_discovery_recent_idx
  ON public.listings (created_at DESC, id DESC) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS saved_listings_discovery_idx
  ON public.saved_listings (listing_id, saved_at DESC);

-- Fixtures never enter the listing table, its match triggers, or seller statistics.
CREATE TABLE IF NOT EXISTS public.discovery_test_listings (
  batch text NOT NULL,
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  title text NOT NULL,
  category text NOT NULL,
  subcategory text NOT NULL,
  price numeric(11,2) NOT NULL,
  negotiable boolean NOT NULL,
  condition text NOT NULL,
  district text NOT NULL,
  payment text NOT NULL,
  description text NOT NULL,
  photo_key text NOT NULL CHECK (photo_key ~ '^[a-z0-9-]+$'),
  created_at timestamptz NOT NULL
);
ALTER TABLE public.discovery_test_listings ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS discovery_test_owner_idx
  ON public.discovery_test_listings (owner_id, created_at DESC, id DESC);
