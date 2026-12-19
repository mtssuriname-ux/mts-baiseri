ALTER TABLE public.listings ADD COLUMN seller_note text NOT NULL DEFAULT ''
  CHECK (char_length(seller_note) <= 1000 AND (category <> 'Diensten' OR seller_note = ''));
-- statement
CREATE TABLE public.market_profile_appearance (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 160),
  avatar_path text UNIQUE,
  cover_path text UNIQUE,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0)
);
-- statement
ALTER TABLE public.market_profile_appearance ENABLE ROW LEVEL SECURITY;
-- statement
CREATE FUNCTION public.queue_old_profile_images() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO public.photo_cleanup(path)
    SELECT path FROM (VALUES (OLD.avatar_path), (OLD.cover_path)) AS photos(path)
    WHERE path IS NOT NULL ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.photo_cleanup(path)
    SELECT path FROM (VALUES (OLD.avatar_path, NEW.avatar_path), (OLD.cover_path, NEW.cover_path)) AS photos(path, replacement)
    WHERE path IS NOT NULL AND path IS DISTINCT FROM replacement ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END
$$;
-- statement
CREATE TRIGGER market_profile_image_cleanup AFTER UPDATE OF avatar_path,cover_path OR DELETE
ON public.market_profile_appearance FOR EACH ROW EXECUTE FUNCTION public.queue_old_profile_images();
-- statement
CREATE OR REPLACE FUNCTION public.review_listing_text() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  content text := lower(concat_ws(' ', NEW.title, NEW.description, NEW.seller_note));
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
-- statement
CREATE OR REPLACE TRIGGER market_review_text AFTER INSERT OR UPDATE OF title,description,seller_note ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.review_listing_text();
