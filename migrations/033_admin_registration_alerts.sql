CREATE TABLE public.market_admin_registrations (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  total_users integer NOT NULL CHECK (total_users > 0)
);

CREATE INDEX market_admin_registrations_recent_idx
  ON public.market_admin_registrations (created_at DESC, user_id DESC);

CREATE TABLE public.market_admin_registration_reads (
  admin_id uuid NOT NULL REFERENCES public.market_admins(user_id) ON DELETE CASCADE,
  registration_id uuid NOT NULL REFERENCES public.market_admin_registrations(user_id) ON DELETE CASCADE,
  PRIMARY KEY (admin_id, registration_id)
);

CREATE INDEX market_admin_registration_reads_event_idx
  ON public.market_admin_registration_reads (registration_id);

ALTER TABLE public.market_admin_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_admin_registration_reads ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.market_registration_tracking (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  started_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.market_registration_tracking DEFAULT VALUES;
ALTER TABLE public.market_registration_tracking ENABLE ROW LEVEL SECURITY;
