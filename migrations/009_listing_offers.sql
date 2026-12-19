BEGIN;

ALTER TABLE public.listing_messages
  ADD COLUMN IF NOT EXISTS offer_amount numeric(11,2),
  ADD COLUMN IF NOT EXISTS offer_status text,
  ADD COLUMN IF NOT EXISTS offer_reference uuid REFERENCES public.listing_messages(id),
  ADD COLUMN IF NOT EXISTS offer_action text;

ALTER TABLE public.listing_messages
  ADD CONSTRAINT listing_messages_offer_shape CHECK (
    (offer_amount IS NULL AND offer_status IS NULL AND offer_action IS NULL AND offer_reference IS NULL)
    OR (offer_amount > 0 AND offer_amount IS NOT NULL AND offer_status IS NOT NULL
      AND offer_status IN ('pending', 'countered', 'accepted', 'declined', 'withdrawn')
      AND offer_action IS NOT NULL AND offer_action IN ('offer', 'counter')
      AND ((offer_action = 'offer') = (offer_reference IS NULL)))
    OR (offer_amount IS NULL AND offer_status IS NULL AND offer_reference IS NOT NULL
      AND offer_action IS NOT NULL AND offer_action IN ('accept', 'decline', 'withdraw'))
  );

CREATE UNIQUE INDEX listing_messages_pending_offer_idx
  ON public.listing_messages (conversation_id) WHERE offer_status = 'pending';

CREATE INDEX listing_messages_accepted_offer_idx
  ON public.listing_messages (conversation_id) WHERE offer_status = 'accepted';

CREATE FUNCTION public.act_on_listing_offer(
  actor text, thread_id uuid, item_id uuid, event_id uuid, operation text,
  proposed_amount numeric, prior_offer_id uuid
) RETURNS TABLE (id uuid, outcome text)
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  item public.listings%ROWTYPE;
  thread public.listing_conversations%ROWTYPE;
  prior public.listing_messages%ROWTYPE;
  existing public.listing_messages%ROWTYPE;
BEGIN
  IF thread_id IS NOT NULL THEN
    SELECT * INTO thread FROM public.listing_conversations c WHERE c.id = thread_id
      AND actor IN (c.buyer_id, c.seller_id);
    IF NOT FOUND THEN RETURN QUERY SELECT NULL::uuid, 'missing'::text; RETURN; END IF;
    item_id := thread.listing_id;
  END IF;

  -- Serialize decisions across every conversation for the same listing.
  SELECT * INTO item FROM public.listings l WHERE l.id = item_id FOR NO KEY UPDATE;
  IF NOT FOUND OR (thread_id IS NULL AND item.owner_id = actor) THEN
    RETURN QUERY SELECT NULL::uuid, 'missing'::text; RETURN;
  END IF;

  IF thread_id IS NULL THEN
    SELECT * INTO thread FROM public.listing_conversations c
      WHERE c.listing_id = item_id AND c.buyer_id = actor;
  END IF;

  SELECT * INTO existing FROM public.listing_messages m WHERE m.id = event_id;
  IF FOUND THEN
    IF existing.conversation_id = thread.id AND existing.sender_id = actor
      AND existing.offer_action = operation AND existing.offer_reference IS NOT DISTINCT FROM prior_offer_id
      AND existing.offer_amount IS NOT DISTINCT FROM proposed_amount THEN
      RETURN QUERY SELECT thread.id, 'ok'::text;
    ELSE
      RETURN QUERY SELECT NULL::uuid, 'conflict'::text;
    END IF;
    RETURN;
  END IF;

  IF item.status <> 'active' AND (item.status = 'removed' OR operation <> 'withdraw') THEN
    RETURN QUERY SELECT NULL::uuid, 'closed'::text; RETURN;
  END IF;

  IF operation IN ('offer', 'counter', 'accept') AND EXISTS (
    SELECT 1 FROM public.listing_conversations c JOIN public.listing_messages m ON m.conversation_id = c.id
    WHERE c.listing_id = item.id AND m.offer_status = 'accepted'
  ) THEN
    RETURN QUERY SELECT NULL::uuid, 'agreed'::text; RETURN;
  END IF;

  IF operation = 'offer' THEN
    IF actor = item.owner_id THEN RETURN QUERY SELECT NULL::uuid, 'forbidden'::text; RETURN; END IF;
    IF EXISTS (SELECT 1 FROM public.listing_messages m WHERE m.conversation_id = thread.id AND m.offer_status = 'pending') THEN
      RETURN QUERY SELECT NULL::uuid, 'pending'::text; RETURN;
    END IF;
    IF thread.id IS NULL THEN
      INSERT INTO public.listing_conversations (listing_id, buyer_id, seller_id)
      VALUES (item.id, actor, item.owner_id)
      ON CONFLICT (listing_id, buyer_id) DO UPDATE SET buyer_id = EXCLUDED.buyer_id
      RETURNING * INTO thread;
    END IF;
  ELSE
    SELECT * INTO prior FROM public.listing_messages m
      WHERE m.id = prior_offer_id AND m.conversation_id = thread.id AND m.offer_amount IS NOT NULL;
    IF NOT FOUND THEN RETURN QUERY SELECT NULL::uuid, 'missing'::text; RETURN; END IF;
    IF (prior.sender_id = actor) <> (operation = 'withdraw') THEN
      RETURN QUERY SELECT NULL::uuid, 'forbidden'::text; RETURN;
    END IF;
    IF prior.offer_status <> 'pending' THEN RETURN QUERY SELECT NULL::uuid, 'conflict'::text; RETURN; END IF;

    UPDATE public.listing_messages m SET offer_status = CASE operation
      WHEN 'counter' THEN 'countered' WHEN 'accept' THEN 'accepted'
      WHEN 'decline' THEN 'declined' WHEN 'withdraw' THEN 'withdrawn'
    END WHERE m.id = prior.id;
  END IF;

  INSERT INTO public.listing_messages
    (id, conversation_id, sender_id, body, offer_amount, offer_status, offer_reference, offer_action)
  VALUES (event_id, thread.id, actor, CASE operation
    WHEN 'offer' THEN 'Bod' WHEN 'counter' THEN 'Tegenbod'
    WHEN 'accept' THEN 'Bod geaccepteerd' WHEN 'decline' THEN 'Bod geweigerd'
    WHEN 'withdraw' THEN 'Bod ingetrokken' END,
    proposed_amount, CASE WHEN proposed_amount IS NOT NULL THEN 'pending' END, prior_offer_id, operation);

  RETURN QUERY SELECT thread.id, 'ok'::text;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.act_on_listing_offer(text, uuid, uuid, uuid, text, numeric, uuid) FROM PUBLIC;

COMMIT;
