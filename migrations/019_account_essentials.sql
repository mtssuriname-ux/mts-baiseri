CREATE TABLE public.account_throttle (
  bucket text PRIMARY KEY, started timestamptz NOT NULL DEFAULT now(),
  latest timestamptz NOT NULL DEFAULT now(), hits integer NOT NULL DEFAULT 1
);
ALTER TABLE public.account_throttle ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.photo_cleanup (
  path text PRIMARY KEY, queued_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.photo_cleanup ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.safe_market_query(q text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT normalize(q,NFKC) !~* '(@|https?://|www[.]|wa[.]me|t[.]me/|[[:alnum:]-]+[.](com|sr|net|org|nl|io|app)([^[:alpha:]]|$)|[0-9]([ ().+-]*[0-9]){6}|[[:alpha:]]+[[:space:]]+(at|apenstaartje)[[:space:]]+[[:alpha:]]+)'
$$;

CREATE FUNCTION public.erase_market_account(uid uuid, expected_email text) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE who text := uid::text;
BEGIN
  PERFORM 1 FROM neon_auth."user" WHERE id=uid AND email=expected_email FOR UPDATE;
  IF NOT FOUND OR EXISTS(SELECT FROM public.market_moderators WHERE user_id=who) THEN RETURN false; END IF;
  INSERT INTO public.photo_cleanup(path) SELECT photo_path FROM public.listings
    WHERE owner_id=who AND photo_path LIKE 'listings/%' ON CONFLICT DO NOTHING;
  DELETE FROM public.push_devices WHERE owner_id=who;
  DELETE FROM public.push_queue WHERE owner_id=who OR source_id IN (SELECT id FROM public.search_requests WHERE owner_id=who);
  DELETE FROM public.market_profiles WHERE owner_id=who;
  DELETE FROM public.market_verification WHERE owner_id=who;
  DELETE FROM public.seller_capacity WHERE owner_id=who;
  DELETE FROM public.market_blocks WHERE blocker_id=who OR blocked_id=who;
  DELETE FROM public.opportunity_skips WHERE seller_id=who;
  DELETE FROM public.search_requests WHERE owner_id=who;
  DELETE FROM public.saved_listings WHERE user_id=who;
  DELETE FROM public.saved_sellers WHERE user_id=who OR seller_id=who;
  DELETE FROM public.discovery_test_listings WHERE owner_id=who;
  DELETE FROM public.seller_ratings WHERE conversation_id IN
    (SELECT id FROM public.listing_conversations WHERE buyer_id=who OR seller_id=who);
  DELETE FROM public.listing_messages WHERE conversation_id IN
    (SELECT id FROM public.listing_conversations WHERE buyer_id=who OR seller_id=who);
  DELETE FROM public.listing_conversations WHERE buyer_id=who OR seller_id=who;
  DELETE FROM public.listing_reports WHERE reporter_id=who OR listing_id IN (SELECT id FROM public.listings WHERE owner_id=who);
  DELETE FROM public.listing_viewers WHERE listing_id IN (SELECT id FROM public.listings WHERE owner_id=who)
    OR viewer_key=encode(sha256(convert_to(listing_id::text||':account:'||who,'UTF8')),'hex');
  DELETE FROM public.listings WHERE owner_id=who;
  DELETE FROM neon_auth."user" WHERE id=uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'account deletion aborted'; END IF;
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION public.erase_market_account(uuid,text) FROM PUBLIC;
