CREATE TABLE public.seller_capacity (
  owner_id text PRIMARY KEY,
  extra integer NOT NULL DEFAULT 0 CHECK (extra >= 0),
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewer text,
  approved boolean,
  CHECK (num_nonnulls(reviewed_at, reviewer, approved) IN (0,3))
);
ALTER TABLE public.seller_capacity ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.seller_slots(seller text)
RETURNS TABLE(used integer, capacity integer, verified boolean, pending boolean, declined boolean)
LANGUAGE sql VOLATILE AS $$
 SELECT (SELECT count(*)::int FROM public.listings WHERE owner_id = seller AND status='active' AND NOT is_example),
   100 + CASE WHEN u."emailVerified" THEN 50 ELSE 0 END + coalesce(c.extra,0),
   coalesce(u."emailVerified",false), c.requested_at IS NOT NULL AND c.reviewed_at IS NULL,
   c.approved IS FALSE AND c.reviewed_at > now() - interval '24 hours'
 FROM (SELECT seller AS id) s LEFT JOIN neon_auth."user" u ON u.id::text=s.id
 LEFT JOIN public.seller_capacity c ON c.owner_id=s.id
$$;

CREATE FUNCTION public.enforce_seller_capacity() RETURNS trigger LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  IF NEW.status <> 'active' OR NEW.is_example THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.owner_id = NEW.owner_id AND OLD.status='active' AND NOT OLD.is_example THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.owner_id, 1717));
  IF EXISTS (SELECT FROM public.seller_slots(NEW.owner_id) WHERE used > capacity) THEN
    RAISE EXCEPTION 'seller capacity reached' USING ERRCODE='PBA02';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER seller_capacity_limit AFTER INSERT OR UPDATE OF owner_id,status,is_example
ON public.listings FOR EACH ROW EXECUTE FUNCTION public.enforce_seller_capacity();
