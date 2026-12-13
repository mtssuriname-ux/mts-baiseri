CREATE TABLE public.market_verification (
 owner_id text NOT NULL,
 channel text NOT NULL CHECK(channel IN ('email','whatsapp')),
 target_hash text NOT NULL,
 sent_at timestamptz NOT NULL DEFAULT now(),
 window_start timestamptz NOT NULL DEFAULT now(),
 sends integer NOT NULL DEFAULT 1,
 attempts integer NOT NULL DEFAULT 0,
 challenge text,
 verified_at timestamptz,
 PRIMARY KEY(owner_id,channel)
);
ALTER TABLE public.market_verification ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX market_phone_once ON public.market_verification(target_hash)
 WHERE channel='whatsapp' AND verified_at IS NOT NULL;

CREATE FUNCTION public.review_listing_text() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  content text := lower(concat_ws(' ', NEW.title, NEW.description));
  flag text;
BEGIN
  IF NEW.is_example OR NEW.status='removed' THEN RETURN NEW; END IF;
  flag := CASE
    WHEN content ~ '(bit[.]ly/|tinyurl[.]com/|t[.]me/|wa[.]me/)' THEN 'Externe doorverwijzing'
    WHEN content ~ '(stuur|geef|deel|send|share).{0,35}(pincode|otp|verificatiecode|wachtwoord|password)' THEN 'Mogelijk verzoek om een geheime code'
    WHEN content ~ '(betaal eerst|eerst overmaken|pay upfront|guaranteed profit|gegarandeerde winst)' THEN 'Mogelijk misleidend betaalverzoek'
    WHEN NEW.title ~ '(.)\1{8,}' THEN 'Herhaalde tekens in titel'
  END;
  IF flag IS NOT NULL THEN
    INSERT INTO public.listing_reports(listing_id,reporter_id,reason,details)
    VALUES (NEW.id,'00000000-0000-0000-0000-000000000000','anders','Automatische controle · ' || flag)
    ON CONFLICT(listing_id,reporter_id) DO UPDATE SET details=excluded.details,created_at=now(),
     decision=null,reviewed_by=null,reviewed_at=null;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER market_review_text AFTER INSERT OR UPDATE OF title,description ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.review_listing_text();
