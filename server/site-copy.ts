import type { NeonQueryFunction } from '@neondatabase/serverless';
import { isCopyKey, isCopyLocale, isCopyStyle, siteCopy } from '../src/siteCopy.js';
import { currentUser } from './auth.js';

type Sql = NeonQueryFunction<false, false>;
const json = (value: unknown, status = 200) => Response.json(value, {
  status, headers: { 'cache-control': 'no-store' },
});
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function siteCopyRequest(request: Request, url: URL, sql: Sql) {
  const access = url.searchParams.get('access') === '1';
  if (request.method === 'GET' && !access) {
    const rows = await sql`SELECT copy_key AS key,locale,copy_text AS text,font_size AS "fontSize",
      font_style AS style,revision FROM public.market_site_copy`;
    return json(rows.filter(row => isCopyKey(row.key) && isCopyLocale(row.locale)));
  }

  if (request.method !== 'GET' && request.method !== 'POST') return json({}, 405);
  if (request.method === 'POST' && (access || (request.headers.has('origin') && request.headers.get('origin') !== url.origin) ||
      !request.headers.get('content-type')?.startsWith('application/json'))) {
    return json({ message: 'Ongeldige aanvraag.' }, 400);
  }
  const user = await currentUser(request);
  const permission = user && await sql`SELECT 1 FROM public.market_site_copy_editors e
    JOIN neon_auth."user" u ON u.id=e.user_id
    WHERE e.user_id=${user.id}::uuid AND u."emailVerified" AND NOT coalesce(u.banned,false)`;
  if (access) return json({ allowed: !!permission?.length });
  if (!user || !permission?.length) return json({ message: 'Je hebt geen toegang tot de teksteditor.' }, user ? 403 : 401);

  const body = await request.json().catch(() => null);
  const { key, locale, revision } = body ?? {};
  if (!isCopyKey(key) || !isCopyLocale(locale) || !(revision === null || typeof revision === 'string' && uuid.test(revision))) {
    return json({ message: 'Kies een geldige vaste tekst en taal.' }, 400);
  }
  const conflict = () => json({ message: 'Deze tekst is intussen aangepast. Sluit dit venster en open de tekst opnieuw.' }, 409);
  if (body.reset === true) {
    if (!revision) return conflict();
    const [removed] = await sql`DELETE FROM public.market_site_copy
      WHERE copy_key=${key} AND locale=${locale} AND revision=${revision}::uuid RETURNING revision`;
    return removed ? json(null) : conflict();
  }

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const { fontSize, style } = body;
  if (!text || text.length > siteCopy[key].limit || /[\u0000-\u0009\u000B-\u001F\u007F]/.test(text) ||
      !isCopyStyle(style) || !(fontSize === null || Number.isInteger(fontSize) && fontSize >= 12 && fontSize <= 40)) {
    return json({ message: 'Controleer de tekst, stijl en tekstgrootte.' }, 400);
  }

  const [changed] = revision === null
    ? await sql`INSERT INTO public.market_site_copy (copy_key,locale,copy_text,font_size,font_style,updated_by)
        VALUES (${key},${locale},${text},${fontSize},${style},${user.id}::uuid)
        ON CONFLICT (copy_key,locale) DO NOTHING
        RETURNING copy_key AS key,locale,copy_text AS text,font_size AS "fontSize",font_style AS style,revision`
    : await sql`UPDATE public.market_site_copy
        SET copy_text=${text},font_size=${fontSize},font_style=${style}, updated_by=${user.id}::uuid,
          updated_at=now(),revision=gen_random_uuid()
        WHERE copy_key=${key} AND locale=${locale} AND revision=${revision}::uuid
        RETURNING copy_key AS key,locale,copy_text AS text,font_size AS "fontSize",font_style AS style,revision`;
  return changed ? json(changed) : conflict();
}
