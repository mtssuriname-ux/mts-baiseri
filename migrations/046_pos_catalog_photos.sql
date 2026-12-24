ALTER TABLE public.market_pos_items
  ADD COLUMN kind text NOT NULL DEFAULT 'product' CHECK (kind IN ('product','service')),
  ADD COLUMN source_listing_id uuid,
  ADD COLUMN photo_path text CHECK (photo_path ~ '^pos-items/[a-zA-Z0-9_-]+[.]webp$'),
  ADD CONSTRAINT market_pos_service_without_stock CHECK (kind <> 'service' OR stock = 0);
CREATE UNIQUE INDEX market_pos_items_source_unique ON public.market_pos_items (owner_id, source_listing_id)
  WHERE source_listing_id IS NOT NULL;

CREATE FUNCTION public.market_pos_photo_cleanup()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.photo_path IS NOT NULL AND (TG_OP='DELETE' OR OLD.photo_path IS DISTINCT FROM NEW.photo_path) THEN
    INSERT INTO public.photo_cleanup(path) VALUES (OLD.photo_path) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER market_pos_photo_cleanup
  AFTER UPDATE OF photo_path OR DELETE ON public.market_pos_items
  FOR EACH ROW EXECUTE FUNCTION public.market_pos_photo_cleanup();

CREATE OR REPLACE FUNCTION public.market_pos_checkout(seller uuid, sale_id uuid, payment_type text, sale_currency text, cart jsonb)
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
    IF item.kind='product' AND item.stock<line.quantity THEN RETURN 'stock'; END IF;
    total := total + item.price_cents::bigint * line.quantity;
    snapshots := snapshots || jsonb_build_array(jsonb_build_object('id', item.id, 'name', item.name,
      'quantity', line.quantity, 'price_cents', item.price_cents));
  END LOOP;

  UPDATE public.market_pos_items i SET stock=i.stock-entry.quantity, revision=i.revision+1
  FROM jsonb_to_recordset(cart) AS entry(id uuid, quantity integer)
  WHERE i.owner_id=seller AND i.id=entry.id AND i.kind='product';

  INSERT INTO public.market_pos_sales (owner_id,id,payment,currency,total_cents,lines,checkout_lines)
  VALUES (seller,sale_id,payment_type,sale_currency,total,snapshots,cart);
  RETURN 'ok';
END
$$;

CREATE OR REPLACE FUNCTION public.market_pos_void(seller uuid, sale_id uuid)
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
  WHERE i.owner_id=seller AND i.id=entry.id AND i.kind='product';
  UPDATE public.market_pos_sales SET voided_at=now() WHERE owner_id=seller AND id=sale_id;
  RETURN 'ok';
END
$$;
