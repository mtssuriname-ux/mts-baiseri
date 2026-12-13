CREATE TABLE public.market_moderators (
  user_id text PRIMARY KEY
);
ALTER TABLE public.market_moderators ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.listing_reports
  ADD COLUMN decision text CHECK (decision IN ('dismissed', 'hidden')),
  ADD COLUMN reviewed_by text,
  ADD COLUMN reviewed_at timestamptz,
  ADD CHECK (num_nonnulls(decision, reviewed_by, reviewed_at) IN (0, 3));

CREATE INDEX listing_reports_open_idx ON public.listing_reports (created_at, listing_id, reporter_id)
  WHERE decision IS NULL;
