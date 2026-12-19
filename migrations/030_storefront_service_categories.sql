CREATE TABLE public.market_service_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  owner_id text GENERATED ALWAYS AS (user_id::text) STORED,
  name text NOT NULL CHECK (name = btrim(name) AND char_length(name) BETWEEN 2 AND 40),
  UNIQUE (owner_id, id)
);

CREATE UNIQUE INDEX market_service_categories_owner_name
  ON public.market_service_categories (user_id, lower(name));

ALTER TABLE public.market_service_categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.listings
  ADD COLUMN storefront_category_id uuid,
  ADD CONSTRAINT listing_storefront_service_only
    CHECK (storefront_category_id IS NULL OR category = 'Diensten'),
  ADD CONSTRAINT listing_storefront_category_owner
    FOREIGN KEY (owner_id, storefront_category_id)
    REFERENCES public.market_service_categories (owner_id, id) ON DELETE SET NULL (storefront_category_id);

CREATE INDEX market_storefront_category_listings
  ON public.listings (owner_id, storefront_category_id, id DESC)
  WHERE storefront_category_id IS NOT NULL;
