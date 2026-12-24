CREATE TABLE public.market_verification_reminders (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL,
  content_key text NOT NULL,
  attempt_started_at timestamptz NOT NULL,
  locked_until timestamptz NOT NULL,
  sent_at timestamptz
);

ALTER TABLE public.market_verification_reminders ENABLE ROW LEVEL SECURITY;
