CREATE TABLE IF NOT EXISTS public.listings (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 100),
  category text NOT NULL,
  subcategory text NOT NULL,
  price numeric(11,2) NOT NULL CHECK (price > 0),
  negotiable boolean NOT NULL,
  condition text NOT NULL CHECK (condition IN ('Nieuw', 'Gebruikt')),
  district text NOT NULL,
  payment text NOT NULL CHECK (payment IN ('Contant', 'Bankoverschrijving', 'Mope')),
  photo_path text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS listings_recent_idx ON public.listings (created_at DESC);
CREATE INDEX IF NOT EXISTS listings_owner_recent_idx ON public.listings (owner_id, created_at DESC);
