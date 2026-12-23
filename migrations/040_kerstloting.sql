BEGIN;

CREATE TABLE public.market_raffles (
  code text PRIMARY KEY,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','frozen','drawn','published')),
  timezone text NOT NULL DEFAULT 'America/Paramaribo' CHECK (timezone = 'America/Paramaribo'),
  starts_at timestamptz,
  closes_at timestamptz NOT NULL,
  draws_at timestamptz,
  publishes_at timestamptz,
  terms_version text,
  terms text,
  policy jsonb NOT NULL DEFAULT '{}',
  approved_at timestamptz,
  approved_by uuid,
  CHECK (status='draft' OR (
    starts_at IS NOT NULL AND draws_at IS NOT NULL AND publishes_at IS NOT NULL
    AND starts_at < closes_at AND closes_at <= draws_at AND draws_at <= publishes_at
    AND approved_at IS NOT NULL AND approved_by IS NOT NULL AND nullif(btrim(terms_version),'') IS NOT NULL
    AND nullif(btrim(terms),'') IS NOT NULL
  ))
);
INSERT INTO public.market_raffles(code,closes_at)
VALUES ('kerst-2026', '2027-01-01 00:00:00 America/Paramaribo');

CREATE TABLE public.market_raffle_operators (
  user_id uuid PRIMARY KEY REFERENCES public.market_admins(user_id) ON DELETE CASCADE
);

CREATE TABLE public.market_raffle_consents (
  code text NOT NULL REFERENCES public.market_raffles(code),
  user_id uuid NOT NULL,
  terms_version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (code,user_id,terms_version)
);

CREATE TABLE public.market_raffle_reviews (
  code text NOT NULL REFERENCES public.market_raffles(code),
  user_id uuid NOT NULL,
  excluded boolean NOT NULL DEFAULT false,
  verified boolean NOT NULL DEFAULT false,
  avatar_approved text,
  cover_approved text,
  PRIMARY KEY (code,user_id)
);

CREATE TABLE public.market_raffle_entries (
  code text NOT NULL REFERENCES public.market_raffles(code),
  user_id uuid NOT NULL,
  checked_at timestamptz NOT NULL,
  lots integer NOT NULL CHECK(lots BETWEEN 0 AND 3),
  basis jsonb NOT NULL,
  PRIMARY KEY (code,user_id)
);

CREATE TABLE public.market_raffle_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL REFERENCES public.market_raffles(code),
  user_id uuid NOT NULL,
  checked_at timestamptz NOT NULL,
  lots integer NOT NULL CHECK(lots BETWEEN 0 AND 3),
  basis jsonb NOT NULL
);
CREATE INDEX market_raffle_events_asof ON public.market_raffle_events(code,user_id,checked_at DESC,id DESC);

-- Assign the code once, while eligible. Only the final ticket table is used for drawing.
CREATE TABLE public.market_raffle_ticket_codes (
  code text NOT NULL REFERENCES public.market_raffles(code),
  user_id uuid NOT NULL,
  serial integer NOT NULL CHECK (serial BETWEEN 1 AND 3),
  ticket uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  PRIMARY KEY (code,user_id,serial),
  FOREIGN KEY (code,user_id) REFERENCES public.market_raffle_entries(code,user_id)
);

CREATE TABLE public.market_raffle_tickets (
  code text NOT NULL REFERENCES public.market_raffles(code),
  user_id uuid NOT NULL,
  serial integer NOT NULL CHECK (serial BETWEEN 1 AND 3),
  ticket uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  PRIMARY KEY (code,user_id,serial)
);

CREATE TABLE public.market_raffle_draws (
  code text PRIMARY KEY REFERENCES public.market_raffles(code),
  drawn_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  operator uuid NOT NULL,
  steps jsonb NOT NULL,
  original_order jsonb NOT NULL
);

CREATE TABLE public.market_raffle_awards (
  code text NOT NULL REFERENCES public.market_raffle_draws(code),
  slot integer NOT NULL CHECK (slot BETWEEN 1 AND 6),
  user_id uuid NOT NULL,
  ticket uuid NOT NULL REFERENCES public.market_raffle_tickets(ticket),
  stage text NOT NULL DEFAULT 'selected' CHECK(stage IN ('selected','contacted','accepted','issued','received','expired','unclaimed')),
  contacted_at timestamptz,
  PRIMARY KEY (code,slot),
  UNIQUE (code,user_id)
);

CREATE TABLE public.market_raffle_reserves (
  code text NOT NULL REFERENCES public.market_raffle_draws(code),
  rank integer NOT NULL CHECK(rank >= 1),
  user_id uuid NOT NULL,
  ticket uuid NOT NULL REFERENCES public.market_raffle_tickets(ticket),
  consumed boolean NOT NULL DEFAULT false,
  PRIMARY KEY (code,rank),
  UNIQUE(code,user_id)
);

CREATE TABLE public.market_raffle_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL REFERENCES public.market_raffle_draws(code),
  user_id uuid NOT NULL,
  slot integer NOT NULL CHECK(slot BETWEEN 1 AND 6),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  read_at timestamptz,
  UNIQUE(code,user_id)
);

CREATE TABLE public.market_raffle_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL REFERENCES public.market_raffles(code),
  operator uuid,
  action text NOT NULL,
  reason text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE public.market_raffles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_raffle_operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_raffle_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_raffle_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_raffle_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_raffle_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_raffle_ticket_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_raffle_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_raffle_draws ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_raffle_awards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_raffle_reserves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_raffle_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_raffle_audit ENABLE ROW LEVEL SECURITY;

-- Check every policy field before enrollment or publication. Approval is deliberately not part of the preview API.
CREATE FUNCTION public.market_raffle_is_approved(c public.market_raffles) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT coalesce(
    c.status <> 'draft' AND c.approved_at IS NOT NULL AND c.approved_by IS NOT NULL AND c.terms <> ''
    AND c.terms !~ '\[[^]]+\]'
    AND NOT EXISTS (
      SELECT 1 FROM unnest(ARRAY['organizer','contact','eligibility','staffExclusions','prizeDelivery',
        'phoneProviders','claimVerification','objection','privacyPolicy','retention','surinameReview','noReserve']) AS k
      WHERE jsonb_typeof(c.policy->k) IS DISTINCT FROM 'string' OR coalesce(btrim(c.policy->>k),'') IN ('','pending')
    )
    AND NOT EXISTS (
      SELECT 1 FROM unnest(ARRAY['existingAccounts','soldListings','requireConsent','requireLogoReview','manualEligibility']) AS k
      WHERE jsonb_typeof(c.policy->k) IS DISTINCT FROM 'boolean'
    )
    AND c.policy->>'tooFew' IN ('stop','award-available')
    AND c.policy->>'publicResult' = 'ticket'
    AND CASE WHEN c.policy->>'reserves' ~ '^(0|[1-9]|1[0-2])$' THEN true ELSE false END
    AND CASE WHEN c.policy->>'claimDays' ~ '^([1-9]|[12][0-9]|30)$' THEN true ELSE false END
    AND (c.draws_at AT TIME ZONE c.timezone)::date = (c.closes_at AT TIME ZONE c.timezone)::date + 2
    AND (c.publishes_at AT TIME ZONE c.timezone)::date = (c.draws_at AT TIME ZONE c.timezone)::date, false
  );
$$;

CREATE FUNCTION public.market_raffle_capture(edition text, participant uuid, campaign_locked boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  c public.market_raffles;
  at_time timestamptz;
  proof record;
  explanation jsonb;
  awarded int := 0;
  why text;
BEGIN
  IF campaign_locked THEN
    SELECT * INTO c FROM public.market_raffles WHERE code=edition;
  ELSE
    SELECT * INTO c FROM public.market_raffles WHERE code=edition FOR SHARE;
  END IF;
  IF NOT FOUND OR c.status <> 'active' OR NOT public.market_raffle_is_approved(c) THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(edition || ':' || participant::text, 41040));
  at_time := clock_timestamp();
  IF at_time < c.starts_at OR at_time >= c.closes_at THEN RETURN; END IF;
  SELECT u.id IS NOT NULL AS exists_user, coalesce(u.banned,false) AS blocked, u."createdAt" AS account_since,
    b.user_id IS NOT NULL AS business, nullif(a.avatar_path,'') AS avatar, nullif(a.cover_path,'') AS cover,
    l.id AS listing, coalesce(r.excluded,false) AS excluded, coalesce(r.verified,false) AS verified,
    coalesce(r.avatar_approved=a.avatar_path AND r.cover_approved=a.cover_path,false) AS logo_review,
    s.user_id IS NOT NULL AS consent
  INTO proof FROM (SELECT participant AS id) p
  LEFT JOIN neon_auth."user" u ON u.id=p.id
  LEFT JOIN public.market_business_profiles b ON b.user_id=u.id
  LEFT JOIN public.market_profile_appearance a ON a.user_id=u.id
  LEFT JOIN public.market_raffle_reviews r ON r.code=c.code AND r.user_id=p.id
  LEFT JOIN public.market_raffle_consents s ON s.code=c.code AND s.user_id=p.id AND s.terms_version=c.terms_version
  LEFT JOIN LATERAL (
    -- Listings are inserted only upon server publication. Server and device drafts are separate.
    SELECT id FROM public.listings
    WHERE owner_id=p.id::text AND created_at>=c.starts_at AND created_at<=at_time AND NOT is_example
    AND category <> 'Diensten' AND (status='active' OR (status='sold' AND (c.policy->>'soldListings')::boolean))
    ORDER BY created_at,id LIMIT 1
  ) l ON true;
  IF NOT proof.exists_user OR proof.blocked THEN why := 'blocked';
  ELSIF proof.excluded THEN why := 'excluded';
  ELSIF NOT (c.policy->>'existingAccounts')::boolean AND proof.account_since < c.starts_at THEN why := 'existing';
  ELSIF proof.listing IS NULL THEN why := 'product';
  ELSIF (c.policy->>'requireConsent')::boolean AND NOT proof.consent THEN why := 'consent';
  ELSIF (c.policy->>'manualEligibility')::boolean AND NOT proof.verified THEN why := 'verification';
  ELSIF NOT proof.business THEN awarded := 1; why := 'qualified';
  ELSIF proof.avatar IS NULL OR proof.cover IS NULL THEN awarded := 2; why := 'images';
  ELSIF (c.policy->>'requireLogoReview')::boolean AND NOT proof.logo_review THEN awarded := 2; why := 'logo_review';
  ELSE awarded := 3; why := 'qualified';
  END IF;
  explanation := jsonb_build_object('reason',why,'business',proof.business,'listing',proof.listing,
    'avatar',proof.avatar IS NOT NULL,'cover',proof.cover IS NOT NULL,'verified',proof.verified);
  -- Avoid creating participation records for unrelated registrations and activity. Always retain reversals.
  IF proof.listing IS NULL AND NOT EXISTS (SELECT 1 FROM public.market_raffle_entries WHERE code=edition AND user_id=participant) THEN RETURN; END IF;
  INSERT INTO public.market_raffle_entries(code,user_id,checked_at,lots,basis)
    VALUES(edition,participant,at_time,awarded,explanation)
    ON CONFLICT(code,user_id) DO UPDATE
    SET checked_at=excluded.checked_at,lots=excluded.lots,basis=excluded.basis
    WHERE market_raffle_entries.lots IS DISTINCT FROM excluded.lots OR market_raffle_entries.basis IS DISTINCT FROM excluded.basis;
  IF FOUND THEN
    INSERT INTO public.market_raffle_events(code,user_id,checked_at,lots,basis)
      VALUES(edition,participant,at_time,awarded,explanation);
  END IF;
  INSERT INTO public.market_raffle_ticket_codes(code,user_id,serial)
    SELECT edition,participant,serial FROM generate_series(1,awarded) serial
    ON CONFLICT (code,user_id,serial) DO NOTHING;
END;
$$;

CREATE FUNCTION public.market_raffle_refresh_fact() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE actor text; edition text;
BEGIN
  IF TG_TABLE_NAME='listings' THEN
    actor := CASE WHEN TG_OP='DELETE' THEN OLD.owner_id ELSE NEW.owner_id END;
  ELSIF TG_TABLE_SCHEMA='neon_auth' THEN
    actor := CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END;
  ELSE
    actor := CASE WHEN TG_OP='DELETE' THEN OLD.user_id ELSE NEW.user_id END;
  END IF;
  IF actor IS NULL OR actor !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN RETURN NULL; END IF;
  FOR edition IN SELECT code FROM public.market_raffles WHERE status='active'
    AND starts_at <= clock_timestamp() AND closes_at > clock_timestamp() ORDER BY code
  LOOP
    PERFORM public.market_raffle_capture(edition,actor::uuid);
    IF TG_TABLE_NAME='listings' AND TG_OP='UPDATE' THEN
      IF OLD.owner_id IS DISTINCT FROM NEW.owner_id AND OLD.owner_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
        PERFORM public.market_raffle_capture(edition,OLD.owner_id::uuid);
      END IF;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;
CREATE TRIGGER market_raffle_listing_fact AFTER INSERT OR UPDATE OF status,category,is_example,owner_id OR DELETE
  ON public.listings FOR EACH ROW EXECUTE FUNCTION public.market_raffle_refresh_fact();
CREATE TRIGGER market_raffle_business_fact AFTER INSERT OR UPDATE OF business_name OR DELETE
  ON public.market_business_profiles FOR EACH ROW EXECUTE FUNCTION public.market_raffle_refresh_fact();
CREATE TRIGGER market_raffle_appearance_fact AFTER INSERT OR UPDATE OF avatar_path,cover_path OR DELETE
  ON public.market_profile_appearance FOR EACH ROW EXECUTE FUNCTION public.market_raffle_refresh_fact();
CREATE TRIGGER market_raffle_user_fact AFTER UPDATE OF banned OR DELETE ON neon_auth."user"
  FOR EACH ROW EXECUTE FUNCTION public.market_raffle_refresh_fact();

CREATE FUNCTION public.market_raffle_freeze(edition text, actor uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE c public.market_raffles;
BEGIN
  SELECT * INTO c FROM public.market_raffles WHERE code=edition FOR UPDATE;
  IF NOT FOUND OR NOT public.market_raffle_is_approved(c) OR clock_timestamp() < c.closes_at THEN RETURN false; END IF;
  IF c.status IN ('frozen','drawn','published') THEN RETURN true; END IF;
  IF c.status <> 'active' THEN RETURN false; END IF;
  INSERT INTO public.market_raffle_tickets(code,user_id,serial,ticket)
  SELECT edition,final.user_id,t.serial,t.ticket FROM (
    SELECT DISTINCT ON(user_id) user_id,lots FROM public.market_raffle_events
    WHERE code=edition AND checked_at<c.closes_at ORDER BY user_id,checked_at DESC,id DESC
  ) final JOIN public.market_raffle_ticket_codes t ON t.code=edition AND t.user_id=final.user_id AND t.serial<=final.lots;
  UPDATE public.market_raffles SET status='frozen' WHERE code=edition;
  INSERT INTO public.market_raffle_audit(code,operator,action,reason,detail)
  VALUES(edition,actor,'freeze','Stand op de sluitingsgrens vastgelegd',
    jsonb_build_object('tickets',(SELECT count(*) FROM public.market_raffle_tickets WHERE code=edition)));
  RETURN true;
END;
$$;

CREATE FUNCTION public.market_raffle_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Campaign history is append-only';
END;
$$;
CREATE TRIGGER market_raffle_audit_immutable BEFORE UPDATE OR DELETE ON public.market_raffle_audit
  FOR EACH ROW EXECUTE FUNCTION public.market_raffle_append_only();
CREATE TRIGGER market_raffle_events_immutable BEFORE UPDATE OR DELETE ON public.market_raffle_events
  FOR EACH ROW EXECUTE FUNCTION public.market_raffle_append_only();
CREATE TRIGGER market_raffle_tickets_immutable BEFORE UPDATE OR DELETE ON public.market_raffle_tickets
  FOR EACH ROW EXECUTE FUNCTION public.market_raffle_append_only();
CREATE TRIGGER market_raffle_draws_immutable BEFORE UPDATE OR DELETE ON public.market_raffle_draws
  FOR EACH ROW EXECUTE FUNCTION public.market_raffle_append_only();

REVOKE ALL ON FUNCTION public.market_raffle_capture(text,uuid,boolean),
  public.market_raffle_refresh_fact(), public.market_raffle_freeze(text,uuid) FROM PUBLIC;

COMMIT;
