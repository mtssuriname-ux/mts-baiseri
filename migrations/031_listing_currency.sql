ALTER TABLE public.listings
  ADD COLUMN currency text NOT NULL DEFAULT 'SRD',
  ADD CONSTRAINT listing_currency_check CHECK (currency IN ('SRD', 'USD'));
