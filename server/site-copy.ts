import type { NeonQueryFunction } from '@neondatabase/serverless';
import { isCopyKey, isCopyLocale, isCopyStyle, siteCopy } from '../src/siteCopy.js';
import { isLayoutKey, isSpacing } from '../src/siteLayout.js';
import { currentUser } from './auth.js';

type Sql = NeonQueryFunction<false, false>;
const json = (value: unknown, status = 200) => Response.json(value, {
  status, headers: { 'cache-control': 'no-store' },
});
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// Internal row keys keep layout settings separate from translated copy and compatible with existing clients.
const layoutPrefix = 'layout-';

function layoutRow(row: Record<string, unknown>) {
  const key = typeof row.key === 'string' && row.key.startsWith(layoutPrefix) && row.key.slice(layoutPrefix.length);
  if (!isLayoutKey(key) || row.locale !== 'nl' || typeof row.text !== 'string') return null;
  try {
    const spacing: unknown = JSON.parse(row.text);
    return isSpacing(spacing) ? { key, spacing, revision: row.revision } : null;
  } catch { return null; }
}

export async function siteCopyRequest(request: Request, url: URL, sql: Sql) {
  const access = url.searchParams.get('access') === '1';
  const layout = url.searchParams.get('layout') === '1';
  const bundle = url.searchParams.get('bundle') === '1';
  if (request.method === 'GET' && !access) {
    const rows = await sql`SELECT copy_key AS key,locale,copy_text AS text,font_size AS "fontSize",
      font_style AS style,revision FROM public.market_site_copy`;
    const overrides = rows.filter(row => isCopyKey(row.key) && isCopyLocale(row.locale));
    if (bundle) return json({ copy: overrides, layout: rows.map(layoutRow).filter(Boolean) });
    return json(layout ? rows.map(layoutRow).filter(Boolean) : overrides);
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
  if (!user || !permission?.length) return json({ message: 'Je hebt geen toegang tot de bewerkmodus.' }, user ? 403 : 401);

  const body = await request.json().catch(() => null);
  const { key, revision } = body ?? {};
  if (!(revision === null || typeof revision === 'string' && uuid.test(revision))) return json({ message: 'Open dit onderdeel opnieuw.' }, 400);
  const rowKey = layout && isLayoutKey(key) ? layoutPrefix + key : !layout && isCopyKey(key) ? key : null;
  const locale = layout ? 'nl' : body.locale;
  if (!rowKey || !isCopyLocale(locale)) return json({ message: 'Kies een geldig onderdeel en taal.' }, 400);
  const conflict = () => json({ message: 'Dit onderdeel is intussen aangepast. Sluit dit venster en open het opnieuw.' }, 409);
  if (body.reset === true) {
    if (!revision) return conflict();
    const [removed] = await sql`DELETE FROM public.market_site_copy
      WHERE copy_key=${rowKey} AND locale=${locale} AND revision=${revision}::uuid RETURNING revision`;
    return removed ? json(null) : conflict();
  }

  const text = layout ? JSON.stringify(body.spacing ?? null) : typeof body.text === 'string' ? body.text.trim() : '';
  const fontSize = layout ? null : body.fontSize;
  const style = layout ? 'default' : body.style;
  if (layout ? !isSpacing(body.spacing) : !isCopyKey(key) || !text || text.length > siteCopy[key].limit ||
      /[\u0000-\u0009\u000B-\u001F\u007F]/.test(text) || !isCopyStyle(style) ||
      !(fontSize === null || Number.isInteger(fontSize) && fontSize >= 12 && fontSize <= 40)) {
    return json({ message: layout ? 'Vul een afstand van 0 tot 32 pixels in.' : 'Controleer de tekst, stijl en tekstgrootte.' }, 400);
  }

  const [changed] = revision === null
    ? await sql`INSERT INTO public.market_site_copy (copy_key,locale,copy_text,font_size,font_style,updated_by)
        VALUES (${rowKey},${locale},${text},${fontSize},${style},${user.id}::uuid)
        ON CONFLICT (copy_key,locale) DO NOTHING
        RETURNING copy_key AS key,locale,copy_text AS text,font_size AS "fontSize",font_style AS style,revision`
    : await sql`UPDATE public.market_site_copy
        SET copy_text=${text},font_size=${fontSize},font_style=${style}, updated_by=${user.id}::uuid,
          updated_at=now(),revision=gen_random_uuid()
        WHERE copy_key=${rowKey} AND locale=${locale} AND revision=${revision}::uuid
        RETURNING copy_key AS key,locale,copy_text AS text,font_size AS "fontSize",font_style AS style,revision`;
  return changed ? json(layout ? layoutRow(changed) : changed) : conflict();
}
