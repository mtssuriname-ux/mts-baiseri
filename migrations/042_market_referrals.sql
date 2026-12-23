BEGIN;

CREATE TABLE public.market_referral_campaigns (
  code text PRIMARY KEY,
  starts_at timestamptz NOT NULL,
  closes_at timestamptz NOT NULL CHECK (closes_at > starts_at),
  approved_at timestamptz,
  finalized_at timestamptz
);

INSERT INTO public.market_referral_campaigns (code, starts_at, closes_at)
VALUES ('uitnodigingen-2027-01', '2027-01-01 00:00 America/Paramaribo', '2027-02-01 00:00 America/Paramaribo');

CREATE TABLE public.market_referral_exclusions (
  campaign text NOT NULL REFERENCES public.market_referral_campaigns(code),
  account uuid NOT NULL,
  PRIMARY KEY (campaign, account)
);

CREATE TABLE public.market_referrals (
  campaign text NOT NULL REFERENCES public.market_referral_campaigns(code),
  member uuid NOT NULL,
  inviter uuid NOT NULL CHECK (member <> inviter),
  source_kind text NOT NULL CHECK (source_kind IN ('listing', 'profile')),
  registered_at timestamptz NOT NULL,
  verified_at timestamptz CHECK (verified_at >= registered_at),
  verified_order bigint UNIQUE,
  exclusion text CHECK (length(exclusion) BETWEEN 4 AND 300),
  CHECK ((verified_at IS NULL) = (verified_order IS NULL)),
  PRIMARY KEY (campaign, member)
);
CREATE INDEX market_referrals_inviter ON public.market_referrals (campaign, inviter, registered_at);
CREATE SEQUENCE public.market_referral_verification_order;

CREATE TABLE public.market_referral_awards (
  campaign text NOT NULL REFERENCES public.market_referral_campaigns(code),
  place smallint NOT NULL CHECK (place BETWEEN 1 AND 3),
  inviter uuid NOT NULL,
  total integer NOT NULL CHECK (total > 0),
  amount_srd integer NOT NULL CHECK (amount_srd = CASE place WHEN 1 THEN 750 WHEN 2 THEN 500 ELSE 250 END),
  paid_at timestamptz,
  PRIMARY KEY (campaign, place),
  UNIQUE (campaign, inviter)
);

CREATE TABLE public.market_referral_results (
  campaign text NOT NULL REFERENCES public.market_referral_campaigns(code),
  inviter uuid NOT NULL,
  place integer NOT NULL CHECK (place>0),
  total integer NOT NULL CHECK (total>0),
  PRIMARY KEY (campaign, inviter),
  UNIQUE (campaign, place)
);

ALTER TABLE public.market_referral_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_referral_exclusions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_referral_awards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_referral_results ENABLE ROW LEVEL SECURITY;

CREATE VIEW public.market_referral_rankings AS
WITH scores AS (
  SELECT r.campaign, r.inviter, count(*)::int AS total, max(r.verified_at) AS reached_at,
    max(r.verified_order) AS reached_order
  FROM public.market_referrals r
  JOIN public.market_referral_campaigns c ON c.code=r.campaign
  JOIN neon_auth."user" newcomer ON newcomer.id=r.member AND newcomer."emailVerified"
  JOIN neon_auth."user" sponsor ON sponsor.id=r.inviter
  WHERE r.exclusion IS NULL AND r.verified_at < c.closes_at
    AND NOT EXISTS (SELECT 1 FROM public.market_referral_exclusions e WHERE e.campaign=r.campaign AND e.account IN (r.inviter,r.member))
    AND NOT coalesce(newcomer.banned AND (newcomer."banExpires" IS NULL OR newcomer."banExpires" > now()),false)
    AND NOT coalesce(sponsor.banned AND (sponsor."banExpires" IS NULL OR sponsor."banExpires" > now()),false)
  GROUP BY r.campaign, r.inviter
)
SELECT campaign, inviter, total, reached_at,
  row_number() OVER (PARTITION BY campaign ORDER BY total DESC, reached_at, reached_order)::int AS place
FROM scores;
REVOKE ALL ON public.market_referral_rankings FROM PUBLIC;

COMMIT;
