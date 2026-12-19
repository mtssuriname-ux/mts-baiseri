CREATE TABLE public.search_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  query text NOT NULL CHECK (char_length(query) BETWEEN 1 AND 100),
  query_key text GENERATED ALWAYS AS (lower(query)) STORED,
  district text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '720 hours'),
  closed_as text CHECK (closed_as IN ('fulfilled', 'cancelled'))
);

CREATE UNIQUE INDEX search_requests_open_scope_idx
  ON public.search_requests (owner_id, query_key, district, category)
  WHERE closed_as IS NULL;

CREATE INDEX search_requests_owner_recent_idx ON public.search_requests (owner_id, created_at DESC);

ALTER TABLE public.search_requests ENABLE ROW LEVEL SECURITY;
