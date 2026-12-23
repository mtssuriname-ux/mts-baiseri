ALTER TABLE public.listings
  DROP CONSTRAINT listings_payment_check,
  ADD CONSTRAINT listings_payment_check CHECK (
    payment IN ('Contant', 'Bankoverschrijving', 'Mope', 'Alle betaalmethoden')
    OR (category = 'Diensten' AND payment = '')
  ) NOT VALID;

ALTER TABLE public.listings VALIDATE CONSTRAINT listings_payment_check;
