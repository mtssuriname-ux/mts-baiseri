BEGIN;

CREATE TABLE IF NOT EXISTS public.listing_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id),
  buyer_id text NOT NULL,
  seller_id text NOT NULL,
  UNIQUE (listing_id, buyer_id),
  CHECK (buyer_id <> seller_id)
);

CREATE TABLE IF NOT EXISTS public.listing_messages (
  id uuid PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES public.listing_conversations(id),
  sender_id text NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE INDEX IF NOT EXISTS listing_conversations_buyer_idx ON public.listing_conversations (buyer_id);
CREATE INDEX IF NOT EXISTS listing_conversations_seller_idx ON public.listing_conversations (seller_id);
CREATE INDEX IF NOT EXISTS listing_messages_history_idx ON public.listing_messages (conversation_id, created_at DESC, id DESC);
ALTER TABLE public.listing_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_messages ENABLE ROW LEVEL SECURITY;

COMMIT;
