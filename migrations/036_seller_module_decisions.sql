BEGIN;

ALTER TABLE public.market_seller_module_requests
  ADD COLUMN decision text CHECK (decision IN ('approved', 'declined')),
  ADD COLUMN decided_at timestamptz,
  ADD COLUMN decided_by uuid REFERENCES public.market_admins(user_id) ON DELETE SET NULL,
  ADD CONSTRAINT module_decision_date CHECK ((decision IS NULL) = (decided_at IS NULL));

CREATE INDEX market_seller_module_requests_open
  ON public.market_seller_module_requests (requested_at, user_id, module) WHERE decision IS NULL;

CREATE TABLE public.market_seller_module_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  module text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('requested', 'viewed', 'approved', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, module, kind),
  FOREIGN KEY (user_id, module) REFERENCES public.market_seller_module_requests(user_id, module) ON DELETE CASCADE
);
CREATE INDEX market_seller_module_events_user ON public.market_seller_module_events (user_id, created_at DESC);
CREATE INDEX market_seller_module_events_requested ON public.market_seller_module_events (created_at DESC) WHERE kind='requested';

CREATE TABLE public.market_seller_module_event_reads (
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.market_seller_module_events(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, event_id)
);
ALTER TABLE public.market_seller_module_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_seller_module_event_reads ENABLE ROW LEVEL SECURITY;

INSERT INTO public.market_seller_module_events (user_id, module, kind, created_at)
  SELECT user_id, module, 'requested', requested_at FROM public.market_seller_module_requests WHERE reviewed_at IS NULL;

COMMIT;
