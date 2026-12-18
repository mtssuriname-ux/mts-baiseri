CREATE TABLE public.market_usernames (
  username text PRIMARY KEY CHECK (username ~ '^[a-z][a-z0-9_-]{1,22}[a-z0-9]$'),
  user_id uuid UNIQUE REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  claim_token uuid,
  reserved_until timestamptz,
  CHECK (
    (user_id IS NOT NULL AND claim_token IS NULL AND reserved_until IS NULL) OR
    (user_id IS NULL AND claim_token IS NOT NULL AND reserved_until IS NOT NULL)
  )
);
ALTER TABLE public.market_usernames ENABLE ROW LEVEL SECURITY;

CREATE VIEW public.market_public_names WITH (security_invoker = true) AS
SELECT u.id::text AS owner_id,
       coalesce(n.username, 'lid-' || left(encode(sha256(convert_to(u.id::text, 'UTF8')), 'hex'), 16)) AS username
FROM neon_auth."user" u
LEFT JOIN public.market_usernames n ON n.user_id = u.id;
REVOKE ALL ON public.market_public_names FROM PUBLIC;
