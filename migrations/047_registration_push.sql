ALTER TABLE public.push_devices ADD COLUMN registration_alerts boolean NOT NULL DEFAULT true;
ALTER TABLE public.push_queue DROP CONSTRAINT push_queue_kind_check,
  ADD CONSTRAINT push_queue_kind_check CHECK(kind IN ('match','opportunity','chat','registration'));

CREATE FUNCTION public.queue_registration_push(recent_id uuid DEFAULT NULL, device_endpoint text DEFAULT NULL)
RETURNS void LANGUAGE sql SET search_path = pg_catalog, public AS $$
  INSERT INTO public.push_queue(endpoint,owner_id,kind,source_id)
  SELECT d.endpoint,d.owner_id,'registration',e.user_id
  FROM public.market_admins a
  JOIN neon_auth."user" u ON u.id=a.user_id
  JOIN public.push_devices d ON d.owner_id=a.user_id::text
  CROSS JOIN LATERAL (
    SELECT r.user_id FROM public.market_admin_registrations r
    WHERE (recent_id IS NULL OR r.user_id=recent_id)
      AND r.created_at > now()-interval '1 day'
      AND NOT EXISTS (SELECT FROM public.market_admin_registration_reads seen WHERE seen.registration_id=r.user_id AND seen.admin_id=a.user_id)
    ORDER BY r.created_at DESC,r.user_id DESC LIMIT 1
  ) e
  WHERE u."emailVerified" AND NOT coalesce(u.banned,false)
    AND d.endpoint LIKE 'https://%' AND d.registration_alerts
    AND (device_endpoint IS NULL OR d.endpoint=device_endpoint)
  ON CONFLICT (endpoint,kind,source_id) DO NOTHING
$$;

CREATE FUNCTION public.queue_new_registration_push()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM public.queue_registration_push(NEW.user_id);
  RETURN NEW;
END
$$;

CREATE TRIGGER market_queue_new_registration_push
  AFTER INSERT ON public.market_admin_registrations
  FOR EACH ROW EXECUTE FUNCTION public.queue_new_registration_push();

REVOKE ALL ON FUNCTION public.queue_registration_push(uuid,text), public.queue_new_registration_push() FROM PUBLIC;
