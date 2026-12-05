CREATE TABLE public.market_profiles (
  owner_id text PRIMARY KEY,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  district text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.market_profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.push_devices (
  endpoint text PRIMARY KEY,
  owner_id text NOT NULL,
  p256dh text NOT NULL,
  auth_key text NOT NULL,
  buyer_matches boolean NOT NULL,
  seller_opportunities boolean NOT NULL,
  categories text[] NOT NULL DEFAULT '{}',
  last_test_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_devices_owner_idx ON public.push_devices (owner_id);
ALTER TABLE public.push_devices ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.push_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint text NOT NULL REFERENCES public.push_devices(endpoint) ON DELETE CASCADE,
  owner_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('match', 'opportunity')),
  source_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  UNIQUE (endpoint, kind, source_id)
);
CREATE INDEX push_queue_pending_idx ON public.push_queue (available_at) WHERE delivered_at IS NULL;
ALTER TABLE public.push_queue ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.queue_buyer_push()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.push_queue (endpoint, owner_id, kind, source_id)
  SELECT d.endpoint, d.owner_id, 'match', NEW.id
  FROM public.search_requests r JOIN public.push_devices d ON d.owner_id = r.owner_id
  WHERE r.id = NEW.request_id AND d.buyer_matches
  ON CONFLICT (endpoint, kind, source_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER queue_buyer_push AFTER INSERT ON public.search_match_notifications
FOR EACH ROW EXECUTE FUNCTION public.queue_buyer_push();

CREATE FUNCTION public.queue_seller_push()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.closed_as IS NULL AND NEW.expires_at > now() THEN
    INSERT INTO public.push_queue (endpoint, owner_id, kind, source_id)
    SELECT d.endpoint, d.owner_id, 'opportunity', NEW.id FROM public.push_devices d
    WHERE d.seller_opportunities AND d.owner_id <> NEW.owner_id
      AND (cardinality(d.categories) = 0 OR NEW.category = ANY(d.categories))
      AND NOT EXISTS (SELECT 1 FROM public.opportunity_skips s WHERE s.seller_id = d.owner_id AND s.request_id = NEW.id)
    ON CONFLICT (endpoint, kind, source_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER queue_seller_push AFTER INSERT OR UPDATE OF expires_at ON public.search_requests
FOR EACH ROW EXECUTE FUNCTION public.queue_seller_push();
