ALTER TABLE public.market_pos_sales ADD COLUMN payments jsonb
  CHECK (payments IS NULL OR jsonb_typeof(payments) = 'array');

CREATE FUNCTION public.market_pos_checkout(seller uuid, sale_id uuid, payment_type text, sale_currency text, cart jsonb, split_payments jsonb)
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

  IF split_payments IS NOT NULL THEN
    IF jsonb_typeof(split_payments) <> 'array' THEN RETURN 'payment'; END IF;
    IF jsonb_array_length(split_payments) NOT BETWEEN 2 AND 4 OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(split_payments) entry
      WHERE jsonb_typeof(entry) <> 'object'
        OR coalesce(entry->>'payment', '') NOT IN ('cash','transfer','card','other')
        OR jsonb_typeof(entry->'amount_cents') IS DISTINCT FROM 'number'
        OR coalesce(entry->>'amount_cents', '') !~ '^[1-9][0-9]{0,13}$'
    ) THEN RETURN 'payment'; END IF;
    IF (SELECT count(DISTINCT entry->>'payment') FROM jsonb_array_elements(split_payments) entry)
      <> jsonb_array_length(split_payments) THEN RETURN 'payment'; END IF;
    SELECT jsonb_agg(entry ORDER BY (entry->>'payment') COLLATE "C")
      INTO split_payments FROM jsonb_array_elements(split_payments) entry;
    payment_type := split_payments->0->>'payment';
  END IF;

  -- A retry of the same checkout must return the original sale without booking stock twice.
  PERFORM pg_advisory_xact_lock(hashtextextended(seller::text, 4510));
  SELECT * INTO previous FROM public.market_pos_sales WHERE owner_id=seller AND id=sale_id;
  IF FOUND THEN
    IF previous.checkout_lines=cart AND previous.payment=payment_type AND previous.currency=sale_currency
      AND (previous.payments IS NOT DISTINCT FROM split_payments)
    THEN RETURN 'ok'; END IF;
    RETURN 'conflict';
  END IF;

  FOR line IN SELECT * FROM jsonb_to_recordset(cart) AS entry(id uuid, quantity integer, price_cents integer) ORDER BY id LOOP
    IF line.quantity IS NULL OR line.quantity NOT BETWEEN 1 AND 10000 OR line.price_cents IS NULL THEN RETURN 'invalid'; END IF;
    SELECT * INTO item FROM public.market_pos_items WHERE owner_id=seller AND id=line.id FOR UPDATE;
    IF NOT FOUND OR NOT item.active THEN RETURN 'unavailable'; END IF;
    IF item.currency<>sale_currency OR item.price_cents<>line.price_cents THEN RETURN 'price'; END IF;
    IF item.kind='product' AND item.stock-item.reserved<line.quantity THEN RETURN 'stock'; END IF;
    total := total + item.price_cents::bigint * line.quantity;
    snapshots := snapshots || jsonb_build_array(jsonb_build_object('id', item.id, 'name', item.name,
      'quantity', line.quantity, 'price_cents', item.price_cents));
  END LOOP;

  IF split_payments IS NOT NULL AND total <> (
    SELECT sum((entry->>'amount_cents')::bigint) FROM jsonb_array_elements(split_payments) entry
  ) THEN RETURN 'payment'; END IF;

  UPDATE public.market_pos_items i SET stock=i.stock-entry.quantity, revision=i.revision+1
  FROM jsonb_to_recordset(cart) AS entry(id uuid, quantity integer)
  WHERE i.owner_id=seller AND i.id=entry.id AND i.kind='product';

  INSERT INTO public.market_pos_sales (owner_id,id,payment,currency,total_cents,lines,checkout_lines,payments)
  VALUES (seller,sale_id,payment_type,sale_currency,total,snapshots,cart,split_payments);
  RETURN 'ok';
END
$$;

REVOKE ALL ON FUNCTION public.market_pos_checkout(uuid,uuid,text,text,jsonb,jsonb) FROM PUBLIC;

-- Keep the legacy signature for already installed clients and overlapping deployments.
CREATE OR REPLACE FUNCTION public.market_pos_checkout(seller uuid, sale_id uuid, payment_type text, sale_currency text, cart jsonb)
RETURNS text LANGUAGE sql SET search_path = pg_catalog, public AS $$
  SELECT public.market_pos_checkout(seller, sale_id, payment_type, sale_currency, cart, NULL::jsonb)
$$;
