LOCK TABLE public.search_requests IN SHARE ROW EXCLUSIVE MODE;

ALTER TABLE public.search_requests ADD COLUMN merged_into uuid REFERENCES public.search_requests(id);

WITH ranked AS (
  SELECT id, first_value(id) OVER (
    PARTITION BY owner_id, query_key
    ORDER BY (expires_at > now()) DESC,
      ((category <> '')::int + (district <> '')::int) DESC,
      (category <> '') DESC, created_at, id
  ) AS retained_id
  FROM public.search_requests WHERE closed_as IS NULL
)
UPDATE public.search_requests r SET merged_into = ranked.retained_id, closed_as = 'cancelled'
FROM ranked WHERE r.id = ranked.id AND ranked.id <> ranked.retained_id;

CREATE UNIQUE INDEX search_requests_one_open_query_idx
  ON public.search_requests (owner_id, query_key) WHERE closed_as IS NULL;

CREATE TABLE public.search_match_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.search_requests(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (request_id, listing_id)
);

ALTER TABLE public.search_match_notifications ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.matches_search_request(r public.search_requests, l public.listings)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT r.closed_as IS NULL AND r.expires_at > now() AND l.status = 'active'
    AND r.owner_id <> l.owner_id
    AND (r.category = '' OR r.category = l.category)
    AND (r.district = '' OR r.district = l.district)
    AND numnode(plainto_tsquery('simple', r.query)) > 0
    AND to_tsvector('simple', concat_ws(' ', l.title, l.category, l.subcategory, l.description))
      @@ plainto_tsquery('simple', r.query)
$$;

CREATE FUNCTION public.notify_search_matches_for_listing()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.status = 'active' THEN
    INSERT INTO public.search_match_notifications (request_id, listing_id)
    SELECT r.id, NEW.id FROM public.search_requests r
    WHERE public.matches_search_request(r, NEW)
    ON CONFLICT (request_id, listing_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER notify_search_matches_for_listing
AFTER INSERT OR UPDATE OF title, category, subcategory, description, district, status ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.notify_search_matches_for_listing();

CREATE FUNCTION public.notify_search_matches_for_request()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.closed_as IS NULL AND NEW.expires_at > now() THEN
    INSERT INTO public.search_match_notifications (request_id, listing_id)
    SELECT NEW.id, l.id FROM public.listings l
    WHERE public.matches_search_request(NEW, l)
    ON CONFLICT (request_id, listing_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER notify_search_matches_for_request
AFTER INSERT OR UPDATE OF expires_at ON public.search_requests
FOR EACH ROW EXECUTE FUNCTION public.notify_search_matches_for_request();

INSERT INTO public.search_match_notifications (request_id, listing_id)
SELECT r.id, l.id FROM public.search_requests r JOIN public.listings l
ON public.matches_search_request(r, l)
ON CONFLICT (request_id, listing_id) DO NOTHING;
