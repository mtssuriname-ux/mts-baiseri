ALTER TABLE public.market_pos_items
  ADD COLUMN shared boolean NOT NULL DEFAULT false,
  ADD COLUMN online_ordering boolean NOT NULL DEFAULT false,
  ADD COLUMN reserved integer NOT NULL DEFAULT 0 CHECK (reserved >= 0 AND reserved <= stock),
  ADD COLUMN batch_size integer CHECK (batch_size BETWEEN 1 AND 10000),
  ADD CHECK (NOT online_ordering OR (shared AND kind = 'product'));

CREATE TABLE public.market_stock_movements (
  seller uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  item_id uuid NOT NULL REFERENCES public.market_pos_items(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('prepare','carry','write-off')),
  quantity integer NOT NULL CHECK (quantity >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (seller,id)
);
CREATE INDEX market_stock_movements_recent ON public.market_stock_movements (seller, created_at DESC);
ALTER TABLE public.market_stock_movements ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.market_pickup_orders (
  id uuid PRIMARY KEY,
  item_id uuid NOT NULL REFERENCES public.market_pos_items(id) ON DELETE CASCADE,
  seller uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  buyer uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL,
  item_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  price_cents integer NOT NULL CHECK (price_cents BETWEEN 1 AND 99999999),
  currency text NOT NULL CHECK (currency IN ('SRD','USD','EUR')),
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','cancelled','collected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE UNIQUE INDEX market_pickup_open_item ON public.market_pickup_orders (buyer,item_id) WHERE status='reserved';
CREATE INDEX market_pickup_seller_recent ON public.market_pickup_orders (seller,status,created_at DESC);
CREATE INDEX market_pickup_buyer_recent ON public.market_pickup_orders (buyer,created_at DESC);
ALTER TABLE public.market_pickup_orders ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.market_sync_pos_listing() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT NEW.shared OR NEW.source_listing_id IS NULL THEN RETURN NULL; END IF;
  UPDATE public.listings SET title=NEW.name, price=NEW.price_cents::numeric/100, currency=NEW.currency
    WHERE id=NEW.source_listing_id AND owner_id=NEW.owner_id::text AND status<>'removed'
      AND (title,price,currency) IS DISTINCT FROM (NEW.name,NEW.price_cents::numeric/100,NEW.currency);
  RETURN NULL;
END
$$;

CREATE TRIGGER market_sync_pos_listing AFTER INSERT OR UPDATE OF shared, source_listing_id, name, price_cents, currency
ON public.market_pos_items FOR EACH ROW EXECUTE FUNCTION public.market_sync_pos_listing();

CREATE FUNCTION public.market_sync_listing_pos() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF (OLD.title,OLD.price,OLD.currency,OLD.price_mode,OLD.category) IS NOT DISTINCT FROM
     (NEW.title,NEW.price,NEW.currency,NEW.price_mode,NEW.category) THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM public.market_pos_items i
    WHERE i.owner_id::text=NEW.owner_id AND i.source_listing_id=NEW.id AND i.shared) THEN RETURN NULL; END IF;
  IF NEW.price_mode<>'fixed' OR NEW.price IS NULL OR NEW.price NOT BETWEEN .01 AND 999999.99 OR EXISTS (
    SELECT FROM public.market_pos_items i WHERE i.owner_id::text=NEW.owner_id AND i.source_listing_id=NEW.id AND i.shared
      AND (i.kind='service') IS DISTINCT FROM (NEW.category='Diensten')) THEN
    RAISE EXCEPTION 'Invalid shared listing' USING ERRCODE='PBA06';
  END IF;
  UPDATE public.market_pos_items SET name=NEW.title, price_cents=(NEW.price*100)::integer,
    currency=NEW.currency, revision=revision+1
    WHERE owner_id::text=NEW.owner_id AND source_listing_id=NEW.id AND shared
      AND (name,price_cents,currency) IS DISTINCT FROM (NEW.title,(NEW.price*100)::integer,NEW.currency);
  RETURN NULL;
END
$$;
CREATE TRIGGER market_sync_listing_pos AFTER UPDATE OF title,price,currency,price_mode,category
ON public.listings FOR EACH ROW EXECUTE FUNCTION public.market_sync_listing_pos();

CREATE FUNCTION public.market_apply_stock_movement(account uuid, movement uuid, article uuid, operation text, amount integer, expected_revision integer)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  item public.market_pos_items%ROWTYPE;
  previous public.market_stock_movements%ROWTYPE;
  moved integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(account::text,4510));
  SELECT * INTO previous FROM public.market_stock_movements WHERE seller=account AND id=movement;
  IF FOUND THEN
    RETURN CASE WHEN previous.item_id=article AND previous.kind=operation
      AND (operation<>'prepare' OR previous.quantity=amount) THEN 'ok' ELSE 'conflict' END;
  END IF;
  SELECT * INTO item FROM public.market_pos_items WHERE owner_id=account AND id=article AND kind='product' FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF operation='prepare' AND amount BETWEEN 1 AND 10000 AND item.batch_size IS NOT NULL AND item.stock+amount<=99999999 THEN
    moved := amount;
    UPDATE public.market_pos_items SET stock=stock+amount,revision=revision+1 WHERE id=article;
  ELSIF operation IN ('carry','write-off') THEN
    IF item.revision IS DISTINCT FROM expected_revision THEN RETURN 'conflict'; END IF;
    moved := item.stock-item.reserved;
    IF operation='write-off' THEN
      UPDATE public.market_pos_items SET stock=reserved,revision=revision+1 WHERE id=article;
    END IF;
  ELSE RETURN 'unavailable';
  END IF;
  INSERT INTO public.market_stock_movements(seller,id,item_id,kind,quantity) VALUES (account,movement,article,operation,moved);
  RETURN 'ok';
END
$$;

CREATE FUNCTION public.market_reserve_pickup(customer uuid, request_id uuid, listing uuid, amount integer, expected_cents integer, expected_currency text)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  item public.market_pos_items%ROWTYPE;
  previous public.market_pickup_orders%ROWTYPE;
  seller_id uuid;
BEGIN
  IF amount IS NULL OR amount NOT BETWEEN 1 AND 100 THEN RETURN 'invalid'; END IF;
  SELECT * INTO previous FROM public.market_pickup_orders WHERE id=request_id;
  IF FOUND THEN
    RETURN CASE WHEN previous.buyer=customer AND previous.listing_id=listing AND previous.quantity=amount
      AND previous.price_cents=expected_cents AND previous.currency=expected_currency THEN 'ok' ELSE 'conflict' END;
  END IF;
  SELECT i.owner_id INTO seller_id FROM public.market_pos_items i
    JOIN public.listings l ON l.id=i.source_listing_id AND l.owner_id=i.owner_id::text
    WHERE l.id=listing AND i.online_ordering;
  IF NOT FOUND OR seller_id=customer THEN RETURN 'unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(seller_id::text,4510));
  SELECT * INTO previous FROM public.market_pickup_orders WHERE id=request_id;
  IF FOUND THEN
    RETURN CASE WHEN previous.buyer=customer AND previous.listing_id=listing AND previous.quantity=amount
      AND previous.price_cents=expected_cents AND previous.currency=expected_currency THEN 'ok' ELSE 'conflict' END;
  END IF;
  SELECT i.* INTO item FROM public.market_pos_items i
    JOIN public.listings l ON l.id=i.source_listing_id AND l.owner_id=i.owner_id::text
    JOIN public.market_seller_module_requests m ON m.user_id=i.owner_id AND m.module='inventory' AND m.decision='approved'
    JOIN public.market_business_profiles b ON b.user_id=i.owner_id
    JOIN neon_auth."user" u ON u.id=i.owner_id
    WHERE i.owner_id=seller_id AND l.id=listing AND i.online_ordering AND i.active AND i.kind='product'
      AND l.status='active' AND NOT l.is_example
      AND NOT coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires">now()),false)
      AND NOT public.market_chat_blocked(i.owner_id::text,customer::text)
    FOR UPDATE OF i;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF item.price_cents IS DISTINCT FROM expected_cents OR item.currency IS DISTINCT FROM expected_currency THEN RETURN 'price'; END IF;
  IF item.stock-item.reserved<amount THEN RETURN 'stock'; END IF;
  INSERT INTO public.market_pickup_orders(id,item_id,seller,buyer,listing_id,item_name,quantity,price_cents,currency)
    VALUES (request_id,item.id,item.owner_id,customer,listing,item.name,amount,item.price_cents,item.currency)
    ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN 'conflict'; END IF;
  UPDATE public.market_pos_items SET reserved=reserved+amount, revision=revision+1 WHERE id=item.id;
  RETURN 'ok';
END
$$;

CREATE FUNCTION public.market_finish_pickup(actor uuid, order_id uuid, next_status text, payment_type text)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  order_row public.market_pickup_orders%ROWTYPE;
  seller_id uuid;
BEGIN
  IF next_status IS NULL OR next_status NOT IN ('cancelled','collected') THEN RETURN 'invalid'; END IF;
  SELECT seller INTO seller_id FROM public.market_pickup_orders WHERE id=order_id AND (seller=actor OR buyer=actor);
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(seller_id::text,4510));
  SELECT * INTO order_row FROM public.market_pickup_orders WHERE id=order_id FOR UPDATE;
  IF NOT FOUND OR (next_status='collected' AND (order_row.seller<>actor OR payment_type IS NULL
    OR payment_type NOT IN ('cash','transfer','card','other'))) THEN RETURN 'unavailable'; END IF;
  IF order_row.status=next_status THEN RETURN 'ok'; END IF;
  IF order_row.status<>'reserved' THEN RETURN 'conflict'; END IF;
  UPDATE public.market_pos_items SET reserved=reserved-order_row.quantity,
    stock=stock-CASE WHEN next_status='collected' THEN order_row.quantity ELSE 0 END, revision=revision+1
    WHERE id=order_row.item_id;
  UPDATE public.market_pickup_orders SET status=next_status,closed_at=now() WHERE id=order_id;
  IF next_status='collected' THEN
    INSERT INTO public.market_pos_sales(owner_id,id,payment,currency,total_cents,lines,checkout_lines)
    VALUES (seller_id,order_id,payment_type,order_row.currency,order_row.quantity::bigint*order_row.price_cents,
      jsonb_build_array(jsonb_build_object('id',order_row.item_id,'name',order_row.item_name,
        'quantity',order_row.quantity,'price_cents',order_row.price_cents)), '[]');
  END IF;
  RETURN 'ok';
END
$$;

CREATE FUNCTION public.market_release_deleted_pickup() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.status='reserved' THEN
    UPDATE public.market_pos_items SET reserved=reserved-OLD.quantity,revision=revision+1 WHERE id=OLD.item_id;
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER market_release_deleted_pickup AFTER DELETE ON public.market_pickup_orders
FOR EACH ROW EXECUTE FUNCTION public.market_release_deleted_pickup();

REVOKE ALL ON FUNCTION public.market_apply_stock_movement(uuid,uuid,uuid,text,integer,integer),
  public.market_reserve_pickup(uuid,uuid,uuid,integer,integer,text),
  public.market_finish_pickup(uuid,uuid,text,text) FROM PUBLIC;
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
    IF item.kind='product' AND item.stock-item.reserved<line.quantity THEN RETURN 'stock'; END IF;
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
  UPDATE public.market_pickup_orders o SET status='cancelled',closed_at=now() WHERE o.seller=$1 AND o.id=sale_id AND o.status='collected';
  UPDATE public.market_pos_sales SET voided_at=now() WHERE owner_id=seller AND id=sale_id;
  RETURN 'ok';
END
$$;

CREATE FUNCTION public.market_publish_stock_link(account uuid, article uuid, listing uuid, expected_revision integer)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE public.market_pos_items i SET shared=true, online_ordering=true, source_listing_id=l.id,
    name=l.title, price_cents=(l.price*100)::integer, currency=l.currency, revision=i.revision+1
  FROM public.listings l
  WHERE l.id=listing AND l.owner_id=account::text AND l.status='active' AND l.category<>'Diensten'
    AND l.price_mode='fixed' AND l.price BETWEEN .01 AND 999999.99 AND i.id=article AND i.owner_id=account
    AND i.source_listing_id IS NULL AND i.kind='product' AND i.revision=expected_revision
    AND EXISTS (SELECT FROM public.market_seller_module_requests m JOIN public.market_business_profiles b ON b.user_id=m.user_id
      WHERE m.user_id=account AND m.module='inventory' AND m.decision='approved');
  IF NOT FOUND THEN RAISE EXCEPTION 'Stock item moved or unavailable' USING ERRCODE='PBA06'; END IF;
END
$$;
REVOKE ALL ON FUNCTION public.market_publish_stock_link(uuid,uuid,uuid,integer) FROM PUBLIC;

-- Only enable matching legacy links automatically. Different prices are confirmed by the seller.
UPDATE public.market_pos_items i SET shared=true, revision=i.revision+1
FROM public.listings l
WHERE l.id=i.source_listing_id AND l.owner_id=i.owner_id::text AND NOT l.is_example AND l.status IN ('active','paused')
  AND NOT i.shared AND l.price_mode='fixed' AND l.price BETWEEN .01 AND 999999.99
  AND l.price*100=i.price_cents AND l.currency=i.currency AND l.title=i.name
  AND (i.kind='service')=(l.category='Diensten');
