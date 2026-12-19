CREATE TABLE public.opportunity_skips (
  seller_id text NOT NULL,
  request_id uuid NOT NULL REFERENCES public.search_requests(id) ON DELETE CASCADE,
  PRIMARY KEY (seller_id, request_id)
);
ALTER TABLE public.opportunity_skips ENABLE ROW LEVEL SECURITY;
