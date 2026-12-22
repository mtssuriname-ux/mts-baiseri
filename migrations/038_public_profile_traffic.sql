CREATE TABLE public.market_public_profile_traffic (
  seller_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  day date NOT NULL,
  visitor uuid NOT NULL,
  views integer NOT NULL DEFAULT 1 CHECK (views BETWEEN 1 AND 300),
  PRIMARY KEY (seller_id, day, visitor)
);

ALTER TABLE public.market_public_profile_traffic ENABLE ROW LEVEL SECURITY;
