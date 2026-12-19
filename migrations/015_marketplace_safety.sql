BEGIN;

CREATE TABLE public.market_blocks (
  blocker_id text NOT NULL,
  blocked_id text NOT NULL,
  CHECK (blocker_id <> blocked_id),
  PRIMARY KEY (blocker_id, blocked_id)
);
ALTER TABLE public.market_blocks ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.listing_reports (
  listing_id uuid NOT NULL REFERENCES public.listings(id),
  reporter_id text NOT NULL,
  reason text NOT NULL CHECK (reason IN ('fraude', 'verboden', 'misleidend', 'anders')),
  details text NOT NULL CHECK (char_length(details) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (listing_id, reporter_id)
);
ALTER TABLE public.listing_reports ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.market_chat_blocked(first_user text, second_user text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.market_blocks
    WHERE (blocker_id, blocked_id) IN ((first_user, second_user), (second_user, first_user))
  )
$$;

CREATE FUNCTION public.prevent_blocked_messages()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.listing_conversations c
    WHERE c.id = NEW.conversation_id AND public.market_chat_blocked(c.buyer_id, c.seller_id)
  ) THEN
    RAISE EXCEPTION 'Contact blocked' USING ERRCODE = 'PBA01';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER prevent_blocked_messages
BEFORE INSERT ON public.listing_messages
FOR EACH ROW EXECUTE FUNCTION public.prevent_blocked_messages();

COMMIT;
