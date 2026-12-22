CREATE TABLE public.market_cme_cash_rate (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  srd_per_usd numeric(10,2) CHECK (srd_per_usd > 0 AND srd_per_usd < 1000000),
  srd_per_eur numeric(10,2) CHECK (srd_per_eur > 0 AND srd_per_eur < 1000000),
  observed_at timestamptz NOT NULL,
  CHECK (srd_per_usd IS NOT NULL OR srd_per_eur IS NOT NULL)
);

ALTER TABLE public.market_cme_cash_rate ENABLE ROW LEVEL SECURITY;
