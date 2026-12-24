CREATE TABLE public.market_pos_items (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  price_cents integer NOT NULL CHECK (price_cents BETWEEN 0 AND 99999999),
  currency text NOT NULL CHECK (currency IN ('SRD','USD','EUR')),
  stock integer NOT NULL CHECK (stock >= 0),
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 0
);
CREATE INDEX market_pos_items_owner_name ON public.market_pos_items (owner_id, lower(name), id);
ALTER TABLE public.market_pos_items ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.market_pos_sales (
  owner_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  payment text NOT NULL CHECK (payment IN ('cash','transfer','card','other')),
  currency text NOT NULL CHECK (currency IN ('SRD','USD','EUR')),
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  lines jsonb NOT NULL CHECK (jsonb_typeof(lines) = 'array'),
  checkout_lines jsonb NOT NULL,
  PRIMARY KEY (owner_id, id)
);
CREATE INDEX market_pos_sales_owner_date ON public.market_pos_sales (owner_id, created_at DESC, id DESC);
ALTER TABLE public.market_pos_sales ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.market_pos_checkout(seller uuid, sale_id uuid, payment_type text, sale_currency text, cart jsonb)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  previous public.market_pos_sales%ROWTYPE;
  item public.market_pos_items%ROWTYPE;
  line record;
  snapshots jsonb := '[]';
  total bigint := 0;
BEGIN
  IF payment_type IS NULL OR payment_type NOT IN ('cash','transfer','card','other')
    OR sale_currency IS NULL OR sale_currency NOT IN ('SRD','USD','EUR')
    OR cart IS NULL OR jsonb_typeof(cart) <> 'array'
  THEN RETURN 'invalid'; END IF;
  IF jsonb_array_length(cart) NOT BETWEEN 1 AND 30
    OR (SELECT count(DISTINCT entry.id) FROM jsonb_to_recordset(cart) entry(id uuid)) <> jsonb_array_length(cart)
  THEN RETURN 'invalid'; END IF;

  -- A retry of the same checkout must return the original sale without booking stock twice.
  PERFORM pg_advisory_xact_lock(hashtextextended(seller::text, 4510));
  SELECT * INTO previous FROM public.market_pos_sales WHERE owner_id=seller AND id=sale_id;
  IF FOUND THEN
    IF previous.checkout_lines=cart AND previous.payment=payment_type AND previous.currency=sale_currency
    THEN RETURN 'ok'; END IF;
    RETURN 'conflict';
  END IF;

  FOR line IN SELECT * FROM jsonb_to_recordset(cart) AS entry(id uuid, quantity integer, price_cents integer) ORDER BY id LOOP
    IF line.quantity IS NULL OR line.quantity NOT BETWEEN 1 AND 10000 OR line.price_cents IS NULL THEN RETURN 'invalid'; END IF;
    SELECT * INTO item FROM public.market_pos_items WHERE owner_id=seller AND id=line.id FOR UPDATE;
    IF NOT FOUND OR NOT item.active THEN RETURN 'unavailable'; END IF;
    IF item.currency<>sale_currency OR item.price_cents<>line.price_cents THEN RETURN 'price'; END IF;
    IF item.stock<line.quantity THEN RETURN 'stock'; END IF;
    total := total + item.price_cents::bigint * line.quantity;
    snapshots := snapshots || jsonb_build_array(jsonb_build_object('id', item.id, 'name', item.name,
      'quantity', line.quantity, 'price_cents', item.price_cents));
  END LOOP;

  UPDATE public.market_pos_items i SET stock=i.stock-entry.quantity, revision=i.revision+1
  FROM jsonb_to_recordset(cart) AS entry(id uuid, quantity integer)
  WHERE i.owner_id=seller AND i.id=entry.id;

  INSERT INTO public.market_pos_sales (owner_id,id,payment,currency,total_cents,lines,checkout_lines)
  VALUES (seller,sale_id,payment_type,sale_currency,total,snapshots,cart);
  RETURN 'ok';
END
$$;

CREATE FUNCTION public.market_pos_void(seller uuid, sale_id uuid)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  sale public.market_pos_sales%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(seller::text, 4510));
  SELECT * INTO sale FROM public.market_pos_sales WHERE owner_id=seller AND id=sale_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF sale.voided_at IS NOT NULL THEN RETURN 'ok'; END IF;

  UPDATE public.market_pos_items i SET stock=i.stock+entry.quantity, revision=i.revision+1
  FROM jsonb_to_recordset(sale.lines) AS entry(id uuid, quantity integer)
  WHERE i.owner_id=seller AND i.id=entry.id;
  UPDATE public.market_pos_sales SET voided_at=now() WHERE owner_id=seller AND id=sale_id;
  RETURN 'ok';
END
$$;

REVOKE ALL ON FUNCTION public.market_pos_checkout(uuid,uuid,text,text,jsonb), public.market_pos_void(uuid,uuid) FROM PUBLIC;
