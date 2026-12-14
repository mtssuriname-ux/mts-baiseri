ALTER TABLE public.search_requests ADD COLUMN IF NOT EXISTS show_first_name boolean NOT NULL DEFAULT false;
