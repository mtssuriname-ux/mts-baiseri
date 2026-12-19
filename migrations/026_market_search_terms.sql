CREATE FUNCTION public.market_search_text(input text)
RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, public AS $$
  WITH normalized AS (
    SELECT btrim(regexp_replace(
      translate(lower(normalize(input, NFKC)), 'áàâäãåéèêëíìîïóòôöõúùûüñç', 'aaaaaaeeeeiiiiooooouuuunc'),
      '[^[:alnum:]]+', ' ', 'g'
    )) AS value
  ), storage AS (
    SELECT regexp_replace(regexp_replace(value,
      '\m(hard ?dis[ck]( drive)?|hard drive|harde ?schijf|h d d)\M', 'hdd', 'g'),
      '\m(solid ?state drive|s s d)\M', 'ssd', 'g') AS value
    FROM normalized
  ), equipment AS (
    SELECT regexp_replace(regexp_replace(regexp_replace(value,
      '\m(usb stick|usb flash drive|usb geheugenstick|flash drive)\M', 'usbstick', 'g'),
      '\m(wifi router|wi fi router|draadloze router)\M', 'wifirouter', 'g'),
      '\m(playstation 5|playstation5|ps 5)\M', 'ps5', 'g') AS value
    FROM storage
  )
  SELECT regexp_replace(value, '\m([0-9]+) (gb|tb|mb)\M', '\1\2', 'g') FROM equipment
$$;

CREATE FUNCTION public.market_search_matches(document text, query text, allow_prefix boolean DEFAULT false)
RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, public AS $$
  WITH terms AS (
    SELECT public.market_search_text(document) AS content, public.market_search_text(query) AS query
  )
  SELECT terms.query <> '' AND (
    to_tsvector('simple', content) @@ plainto_tsquery('simple', terms.query)
    OR (allow_prefix AND terms.query ~ '^[a-z]{2,}$' AND content ~ ('(^| )' || terms.query || '[a-z0-9]'))
  )
  FROM terms
$$;

CREATE OR REPLACE FUNCTION public.matches_search_request(r public.search_requests, l public.listings)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT r.closed_as IS NULL AND r.expires_at > now() AND l.status = 'active' AND NOT l.is_example
    AND r.owner_id <> l.owner_id
    AND (r.category = '' OR r.category = l.category)
    AND (r.district = '' OR r.district = l.district)
    AND public.market_search_matches(concat_ws(' ', l.title, l.category, l.subcategory, l.description), r.query)
$$;
