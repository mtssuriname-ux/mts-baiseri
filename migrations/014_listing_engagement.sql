ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS view_count integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.listing_viewers (
  listing_id uuid NOT NULL REFERENCES public.listings(id),
  viewer_key text NOT NULL,
  PRIMARY KEY (listing_id, viewer_key)
);
ALTER TABLE public.listing_viewers ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.seller_ratings (
  listing_id uuid PRIMARY KEY REFERENCES public.listings(id),
  conversation_id uuid NOT NULL REFERENCES public.listing_conversations(id),
  seller_id text NOT NULL,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 5)
);
ALTER TABLE public.seller_ratings ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS seller_ratings_seller_idx ON public.seller_ratings (seller_id);
