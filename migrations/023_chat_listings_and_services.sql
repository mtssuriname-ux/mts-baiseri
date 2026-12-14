ALTER TABLE public.listing_messages
  ADD COLUMN attachment_listing_id uuid REFERENCES public.listings(id) ON DELETE SET NULL;
CREATE INDEX listing_messages_attachment_idx ON public.listing_messages (attachment_listing_id)
  WHERE attachment_listing_id IS NOT NULL;
ALTER TABLE public.listings DROP CONSTRAINT listings_condition_check;
ALTER TABLE public.listings ADD CONSTRAINT listings_condition_check CHECK (
  (category = 'Diensten' AND condition = 'Niet van toepassing')
  OR (category <> 'Diensten' AND condition IN ('Nieuw', 'Gebruikt'))
);
