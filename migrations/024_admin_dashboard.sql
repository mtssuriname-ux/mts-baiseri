CREATE TABLE public.market_admins (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE
);
ALTER TABLE public.market_admins ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.market_admin_actions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor uuid NOT NULL,
  target uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('block','unblock','set-extra','delete')),
  extra integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.market_admin_actions ENABLE ROW LEVEL SECURITY;

INSERT INTO public.market_admins(user_id)
SELECT id FROM neon_auth."user"
WHERE lower(email)='mtssuriname@gmail.com' AND "emailVerified" AND NOT coalesce(banned,false);

CREATE FUNCTION public.market_admin_change(actor_id uuid, target_id uuid, operation text, extra_slots integer DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE target_email text;
BEGIN
  IF NOT EXISTS (
    SELECT FROM public.market_admins a JOIN neon_auth."user" u ON u.id=a.user_id
    WHERE a.user_id=actor_id AND u."emailVerified" AND NOT coalesce(u.banned,false)
  ) THEN RETURN 'forbidden'; END IF;

  IF target_id=actor_id AND operation <> 'set-extra' OR
     target_id<>actor_id AND EXISTS (SELECT FROM public.market_admins WHERE user_id=target_id)
  THEN RETURN 'protected'; END IF;

  SELECT email INTO target_email FROM neon_auth."user" WHERE id=target_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;

  IF operation IN ('block','unblock') THEN
    UPDATE neon_auth."user"
    SET banned=(operation='block'), "banReason"=CASE WHEN operation='block' THEN 'Geblokkeerd door BaiSeri' END,
        "banExpires"=NULL, "updatedAt"=now()
    WHERE id=target_id;
    IF operation='block' THEN DELETE FROM neon_auth."session" WHERE "userId"=target_id; END IF;
  ELSIF operation='set-extra' AND extra_slots BETWEEN 0 AND 1000000 THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(target_id::text,1717));
    INSERT INTO public.seller_capacity(owner_id,extra,reviewed_at,reviewer,approved)
    VALUES (target_id::text,extra_slots,now(),actor_id::text,true)
    ON CONFLICT (owner_id) DO UPDATE SET extra=EXCLUDED.extra;
  ELSIF operation='delete' THEN
    DELETE FROM public.market_moderators WHERE user_id=target_id::text;
    IF NOT public.erase_market_account(target_id,target_email) THEN
      RAISE EXCEPTION 'account deletion aborted';
    END IF;
  ELSE
    RETURN 'invalid';
  END IF;

  INSERT INTO public.market_admin_actions(actor,target,action,extra)
  VALUES (actor_id,target_id,operation,extra_slots);
  RETURN 'ok';
END
$$;
REVOKE ALL ON FUNCTION public.market_admin_change(uuid,uuid,text,integer) FROM PUBLIC;
