CREATE TABLE public.market_site_traffic (
  day date NOT NULL,
  visitor uuid NOT NULL,
  views integer NOT NULL DEFAULT 1 CHECK (views BETWEEN 1 AND 300),
  PRIMARY KEY (day, visitor)
);

ALTER TABLE public.market_site_traffic ENABLE ROW LEVEL SECURITY;
