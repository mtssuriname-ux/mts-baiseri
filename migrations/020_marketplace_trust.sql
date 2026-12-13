CREATE TABLE public.market_deals (
  listing_id uuid PRIMARY KEY REFERENCES public.listings ON DELETE CASCADE,
  conversation_id uuid UNIQUE NOT NULL REFERENCES public.listing_conversations ON DELETE CASCADE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz
);
ALTER TABLE public.market_deals ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.market_reviews (
  conversation_id uuid NOT NULL REFERENCES public.market_deals(conversation_id) ON DELETE CASCADE,
  author text NOT NULL, recipient text NOT NULL, seller_review boolean NOT NULL,
  stars smallint NOT NULL CHECK(stars BETWEEN 1 AND 5),
  comment text NOT NULL CHECK(length(comment)<=300),
  PRIMARY KEY(conversation_id,author), CHECK(author<>recipient)
);
ALTER TABLE public.market_reviews ENABLE ROW LEVEL SECURITY;
CREATE INDEX market_recipient_reviews ON public.market_reviews(recipient,seller_review);

CREATE TABLE public.user_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reporter uuid NOT NULL REFERENCES neon_auth."user" ON DELETE CASCADE,
  subject uuid NOT NULL REFERENCES neon_auth."user" ON DELETE CASCADE,
  reason text NOT NULL, details text NOT NULL CHECK(length(details)<=500), created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz, reviewer text, CHECK(reporter<>subject)
);
ALTER TABLE public.user_reports ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX one_open_user_report ON public.user_reports(reporter,subject) WHERE reviewed_at IS NULL;

CREATE FUNCTION public.deal_action(thread uuid, actor text, op text) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE c public.listing_conversations; item public.listings; d public.market_deals; note text;
BEGIN
  SELECT * INTO c FROM public.listing_conversations WHERE id=thread AND actor IN (buyer_id,seller_id);
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  SELECT * INTO item FROM public.listings WHERE id=c.listing_id FOR UPDATE;
  IF NOT FOUND OR item.is_example OR item.owner_id<>c.seller_id OR item.status='removed' THEN RETURN 'missing'; END IF;
  SELECT * INTO d FROM public.market_deals WHERE listing_id=item.id;
  IF d.confirmed_at IS NOT NULL THEN RETURN 'closed'; END IF;
  IF op='cancel' AND d.conversation_id=thread THEN
    DELETE FROM public.market_deals WHERE conversation_id=thread;
    IF public.market_chat_blocked(c.buyer_id,c.seller_id) THEN RETURN 'cancel'; END IF;
    note:='De verkoop is niet bevestigd. De aanvraag is gesloten.';
  ELSIF public.market_chat_blocked(c.buyer_id,c.seller_id) THEN RETURN 'blocked';
  ELSIF op='request' AND c.seller_id=actor AND d.listing_id IS NULL THEN
    IF EXISTS (SELECT FROM public.listing_conversations t JOIN public.listing_messages m ON m.conversation_id=t.id
      WHERE t.listing_id=item.id AND t.id<>thread AND m.offer_status='accepted') THEN RETURN 'other'; END IF;
    UPDATE public.listings SET status='sold' WHERE id=item.id;
    INSERT INTO public.market_deals(listing_id,conversation_id) VALUES(item.id,thread);
    note:='De verkoper heeft de overdracht bevestigd. Bevestig alleen als je het artikel hebt ontvangen.';
  ELSIF op='confirm' AND c.buyer_id=actor AND d.conversation_id=thread AND item.status='sold' THEN
    UPDATE public.market_deals SET confirmed_at=now() WHERE conversation_id=thread;
    note:='De koper heeft de ontvangst bevestigd. Jullie kunnen elkaar nu beoordelen.';
  ELSE RETURN 'closed';
  END IF;
  INSERT INTO public.listing_messages(id,conversation_id,sender_id,body) VALUES(gen_random_uuid(),thread,actor,note);
  RETURN op;
END
$$;
REVOKE ALL ON FUNCTION public.deal_action(uuid,text,text) FROM PUBLIC;

ALTER TABLE public.listings ADD COLUMN photo_digest text;
CREATE UNIQUE INDEX market_duplicate_photo ON public.listings(owner_id,photo_digest,lower(btrim(title)))
 WHERE status='active' AND NOT is_example AND photo_digest IS NOT NULL;

CREATE FUNCTION public.market_listing_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.is_example THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND NEW.status<>'removed' AND EXISTS (SELECT FROM public.market_deals WHERE listing_id=NEW.id) THEN
    RAISE EXCEPTION 'deal locked' USING ERRCODE='PBA03';
  END IF;
  IF TG_OP='INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.owner_id,1717));
    IF (SELECT count(*) FROM public.listings WHERE owner_id=NEW.owner_id AND NOT is_example AND created_at>now()-interval '10 minutes')>=10
    THEN RAISE EXCEPTION 'listing rate' USING ERRCODE='PBA04'; END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER market_listing_guard BEFORE INSERT OR UPDATE OF status,title,photo_path ON public.listings
 FOR EACH ROW EXECUTE FUNCTION public.market_listing_guard();

CREATE INDEX market_message_recent ON public.listing_messages(sender_id,created_at);
CREATE FUNCTION public.market_message_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.sender_id,1720));
  IF EXISTS(SELECT FROM public.listing_messages WHERE id=NEW.id) THEN RETURN NEW; END IF;
  IF (SELECT count(*) FROM public.listing_messages WHERE sender_id=NEW.sender_id AND created_at>now()-interval '1 minute')>=20 OR
     (NEW.offer_action IS NULL AND (SELECT count(*) FROM public.listing_messages WHERE sender_id=NEW.sender_id
       AND created_at>now()-interval '1 minute' AND lower(btrim(body))=lower(btrim(NEW.body)))>=4)
    THEN RAISE EXCEPTION 'message rate' USING ERRCODE='PBA05'; END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER market_message_guard BEFORE INSERT ON public.listing_messages FOR EACH ROW EXECUTE FUNCTION public.market_message_guard();
