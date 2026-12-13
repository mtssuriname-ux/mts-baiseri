ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS is_example boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.matches_search_request(r public.search_requests, l public.listings)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT r.closed_as IS NULL AND r.expires_at > now() AND l.status = 'active' AND NOT l.is_example
    AND r.owner_id <> l.owner_id
    AND (r.category = '' OR r.category = l.category)
    AND (r.district = '' OR r.district = l.district)
    AND numnode(plainto_tsquery('simple', r.query)) > 0
    AND to_tsvector('simple', concat_ws(' ', l.title, l.category, l.subcategory, l.description))
      @@ plainto_tsquery('simple', r.query)
$$;

CREATE OR REPLACE FUNCTION public.prevent_example_conversations()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.listings WHERE id = NEW.listing_id AND is_example) THEN
    RAISE EXCEPTION 'Example listings cannot have buyer conversations' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER prevent_example_conversations
BEFORE INSERT OR UPDATE OF listing_id ON public.listing_conversations
FOR EACH ROW EXECUTE FUNCTION public.prevent_example_conversations();
