ALTER TABLE public.market_referral_awards
  ADD COLUMN payment_reference text,
  ADD CONSTRAINT market_referral_payment_reference_valid CHECK (
    payment_reference IS NULL OR (paid_at IS NOT NULL AND char_length(btrim(payment_reference)) BETWEEN 1 AND 120)
  );
