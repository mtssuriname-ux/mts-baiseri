CREATE TABLE public.market_business_profiles (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  business_name text NOT NULL CHECK (char_length(btrim(business_name)) BETWEEN 2 AND 80),
  phone text NOT NULL DEFAULT '' CHECK (char_length(phone) <= 24),
  facebook text NOT NULL DEFAULT '' CHECK (char_length(facebook) <= 300),
  website text NOT NULL DEFAULT '' CHECK (char_length(website) <= 300),
  published_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.market_business_profiles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.listings
  ADD COLUMN price_mode text NOT NULL DEFAULT 'fixed',
  ALTER COLUMN price DROP NOT NULL,
  DROP CONSTRAINT listings_payment_check,
  ADD CONSTRAINT listings_payment_check CHECK (
    payment IN ('Contant', 'Bankoverschrijving', 'Mope') OR (category = 'Diensten' AND payment = '')
  ),
  ADD CONSTRAINT listings_price_mode_check CHECK (
    (price_mode = 'fixed' AND price IS NOT NULL)
    OR (category = 'Diensten' AND (
      (price_mode = 'from' AND price IS NOT NULL) OR (price_mode = 'quote' AND price IS NULL)
    ))
  );
CREATE INDEX market_profile_active_listings ON public.listings (owner_id, id DESC)
  WHERE status = 'active' AND NOT is_example;
