ALTER TABLE public.push_devices ADD COLUMN chat_alerts boolean NOT NULL DEFAULT false;
ALTER TABLE public.push_queue DROP CONSTRAINT push_queue_kind_check;
ALTER TABLE public.push_queue ADD CONSTRAINT push_queue_kind_check CHECK(kind IN ('match','opportunity','chat'));
ALTER TABLE public.listing_messages ADD COLUMN alert_type text;
CREATE TABLE public.seen_opportunities(
  viewer uuid REFERENCES neon_auth."user" ON DELETE CASCADE,
  request_id uuid REFERENCES public.search_requests ON DELETE CASCADE,
  PRIMARY KEY(viewer,request_id)
);
ALTER TABLE public.seen_opportunities ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.enqueue_chat_alert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.push_queue(endpoint,owner_id,kind,source_id)
    SELECT d.endpoint,d.owner_id,'chat',NEW.id
    FROM public.listing_conversations c JOIN public.push_devices d
      ON d.owner_id=CASE WHEN NEW.sender_id=c.buyer_id THEN c.seller_id ELSE c.buyer_id END
    WHERE c.id=NEW.conversation_id AND d.chat_alerts AND NOT public.market_chat_blocked(c.buyer_id,c.seller_id)
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END
$$;
CREATE TRIGGER enqueue_chat_alert AFTER INSERT ON public.listing_messages FOR EACH ROW EXECUTE FUNCTION public.enqueue_chat_alert();

CREATE FUNCTION public.review_alert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT public.market_chat_blocked(NEW.author,NEW.recipient) THEN
    INSERT INTO public.listing_messages(id,conversation_id,sender_id,body,alert_type)
      VALUES(gen_random_uuid(),NEW.conversation_id,NEW.author,'Er is een nieuwe beoordeling voor je.','review');
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER review_alert AFTER INSERT ON public.market_reviews FOR EACH ROW EXECUTE FUNCTION public.review_alert();
CREATE OR REPLACE FUNCTION public.deal_action(thread uuid, actor text, op text) RETURNS text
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
  INSERT INTO public.listing_messages(id,conversation_id,sender_id,body,alert_type) VALUES(gen_random_uuid(),thread,actor,note,'deal-'||op);
  RETURN op;
END
$$;
