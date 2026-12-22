BEGIN;

CREATE TABLE public.market_site_copy_editors (
  user_id uuid PRIMARY KEY REFERENCES public.market_admins(user_id) ON DELETE CASCADE
);

INSERT INTO public.market_site_copy_editors (user_id)
  SELECT a.user_id FROM public.market_admins a
  JOIN neon_auth."user" u ON u.id=a.user_id
  WHERE lower(u.email)='mtssuriname@gmail.com' AND u."emailVerified" AND NOT coalesce(u.banned,false);

CREATE TABLE public.market_site_copy (
  copy_key text NOT NULL CHECK (copy_key ~ '^[a-z][a-z0-9-]{0,78}$'),
  locale text NOT NULL CHECK (locale IN ('nl', 'en', 'srn')),
  copy_text text NOT NULL CHECK (char_length(btrim(copy_text)) BETWEEN 1 AND 220),
  font_size integer CHECK (font_size BETWEEN 12 AND 40),
  font_style text NOT NULL CHECK (font_style IN ('default', 'bold', 'italic', 'bold-italic', 'serif', 'monospace')),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  PRIMARY KEY (copy_key, locale)
);

ALTER TABLE public.market_site_copy_editors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_site_copy ENABLE ROW LEVEL SECURITY;

COMMIT;
