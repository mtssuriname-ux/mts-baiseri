BEGIN;
ALTER TABLE public.listings DROP CONSTRAINT listing_currency_check,
  ADD CONSTRAINT listing_currency_check CHECK (currency IN ('SRD', 'USD', 'EUR')) NOT VALID;
COMMIT;
ALTER TABLE public.listings VALIDATE CONSTRAINT listing_currency_check;
