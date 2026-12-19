ALTER TABLE public.listings ADD COLUMN description text NOT NULL DEFAULT ''
  CHECK (char_length(description) <= 1000);

CREATE TABLE public.saved_listings (
  user_id text NOT NULL,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);

CREATE TABLE public.saved_sellers (
  user_id text NOT NULL,
  seller_id text NOT NULL,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, seller_id),
  CHECK (user_id <> seller_id)
);

ALTER TABLE public.saved_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_sellers ENABLE ROW LEVEL SECURITY;
