BEGIN;

CREATE TABLE public.market_seller_module_requests (
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  module text NOT NULL CHECK (module IN ('customers', 'inventory', 'orders')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewer_id uuid REFERENCES public.market_admins(user_id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, module)
);

CREATE INDEX market_seller_module_requests_pending
  ON public.market_seller_module_requests (requested_at, user_id, module)
  WHERE reviewed_at IS NULL;

ALTER TABLE public.market_seller_module_requests ENABLE ROW LEVEL SECURITY;

COMMIT;
