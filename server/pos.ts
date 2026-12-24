import type { NeonQueryFunction } from '@neondatabase/serverless';
import { isCurrency } from '../src/currency.js';
import { isPosPayment, posMaxLines, posPageSize, surinameDay } from '../src/pos.js';
import { currentUser } from './auth.js';

type Sql = NeonQueryFunction<false, false>;
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const isId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const fail = (message: string, status: number) => reply({ message }, status);

export async function sellerPos(request: Request, url: URL, sql: Sql) {
  const user = await currentUser(request);
  if (!user) return fail('Log eerst in.', 401);
  const seller = user.id;
  const [access] = await sql`SELECT 1 FROM public.market_seller_module_requests r
    JOIN public.market_business_profiles b ON b.user_id=r.user_id
    WHERE r.user_id=${seller}::uuid AND r.module='inventory' AND r.decision='approved'`;
  if (!access) return fail('Je hebt toestemming nodig voor Voorraad & kassa.', 403);

  const page = Math.max(0, Math.min(100000, Number.parseInt(url.searchParams.get('page') ?? '', 10) || 0));
  const limit = posPageSize + 1;
  const offset = page * posPageSize;

  if (request.method === 'GET') {
    const section = url.searchParams.get('section') ?? 'items';
    if (section === 'items') {
      const query = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
      const includeInactive = url.searchParams.get('inventory') === '1';
      const rows = await sql`SELECT id,name,price_cents,currency,stock,active,revision FROM public.market_pos_items
        WHERE owner_id=${seller}::uuid AND (${includeInactive} OR active)
          AND strpos(lower(name),lower(${query}))>0
        ORDER BY active DESC,lower(name),id LIMIT ${limit} OFFSET ${offset}`;
      return reply({ items: rows.slice(0, posPageSize), more: rows.length > posPageSize });
    }
    if (section === 'sales') {
      const day = url.searchParams.get('day') ?? surinameDay();
      const parsed = new Date(day + 'T00:00:00Z');
      if (!/^\d{4}-\d\d-\d\d$/.test(day) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day || day < '2000-01-01')
        return fail('Kies een geldige datum.', 400);
      const window = sql`owner_id=${seller}::uuid
        AND created_at >= ${day}::date::timestamp AT TIME ZONE 'America/Paramaribo'
        AND created_at < (${day}::date + 1)::timestamp AT TIME ZONE 'America/Paramaribo'`;
      const [sales, totals] = await sql.transaction([
        sql`SELECT id,created_at,voided_at,payment,currency,total_cents,lines
          FROM public.market_pos_sales WHERE ${window} ORDER BY created_at DESC,id DESC LIMIT ${limit} OFFSET ${offset}`,
        sql`SELECT currency,payment,sum(total_cents)::text AS total_cents,count(*)::int AS count
          FROM public.market_pos_sales WHERE ${window} AND voided_at IS NULL GROUP BY currency,payment ORDER BY currency,payment`,
      ], { isolationLevel: 'RepeatableRead', readOnly: true });
      return reply({ sales: sales.slice(0, posPageSize), more: sales.length > posPageSize, totals });
    }
    return fail('Kies een geldig overzicht.', 400);
  }
  if (request.method !== 'POST') return fail('Ongeldige aanvraag.', 405);

  const input = await request.json().catch(() => null);
  if (!isId(input?.id)) return fail('Ongeldige aanvraag.', 400);
  if (input.action === 'save-item') {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 100 || !integer(input.price_cents, 0, 99999999) || !isCurrency(input.currency)
      || !integer(input.stock, 0, 99999999) || typeof input.active !== 'boolean'
      || (input.revision !== null && !integer(input.revision, 0, 2147483646)))
      return fail('Controleer de naam, prijs en voorraad.', 400);
    const result = input.revision === null
      ? await sql`INSERT INTO public.market_pos_items (id,owner_id,name,price_cents,currency,stock,active)
          VALUES (${input.id}::uuid,${seller}::uuid,${name},${input.price_cents},${input.currency},${input.stock},${input.active})
          ON CONFLICT (id) DO NOTHING RETURNING id`
      : await sql`UPDATE public.market_pos_items SET name=${name}, price_cents=${input.price_cents},
          currency=${input.currency}, stock=${input.stock}, active=${input.active}, revision=revision+1
          WHERE owner_id=${seller}::uuid AND id=${input.id}::uuid AND revision=${input.revision} RETURNING id`;
    if (!result.length) return fail('Dit artikel is intussen gewijzigd of opgeslagen. Open het opnieuw om de actuele voorraad te zien.', 409);
    return reply({ ok: true });
  }
  if (input.action === 'checkout') {
    if (!isPosPayment(input.payment) || !isCurrency(input.currency) || !Array.isArray(input.lines)
      || !input.lines.length || input.lines.length > posMaxLines) return fail('Controleer de artikelen en betaalwijze.', 400);
    const lines: { id: string; quantity: number; price_cents: number }[] = [];
    for (const line of input.lines) {
      if (!isId(line?.id) || !integer(line.quantity, 1, 10000) || !integer(line.price_cents, 0, 99999999))
        return fail('Controleer de aantallen en prijzen.', 400);
      lines.push({ id: line.id.toLowerCase(), quantity: line.quantity, price_cents: line.price_cents });
    }
    lines.sort((a, b) => a.id.localeCompare(b.id));
    if (new Set(lines.map(line => line.id)).size !== lines.length) return fail('Elk artikel mag één keer voorkomen.', 400);
    const [result] = await sql`SELECT public.market_pos_checkout(${seller}::uuid,${input.id}::uuid,
      ${input.payment},${input.currency},${JSON.stringify(lines)}::jsonb) AS status`;
    if (result.status === 'ok') {
      const [sale] = await sql`SELECT id,created_at,voided_at,payment,currency,total_cents,lines
        FROM public.market_pos_sales WHERE owner_id=${seller}::uuid AND id=${input.id}::uuid`;
      return reply({ ok: true, sale });
    }
    const messages: Record<string, string> = {
      stock: 'Onvoldoende voorraad. Controleer het aantal in de verkoop.',
      unavailable: 'Een artikel is niet meer beschikbaar. Verwijder het uit de verkoop.',
      price: 'Een prijs of valuta is gewijzigd. Verwijder het artikel en voeg het opnieuw toe.',
      conflict: 'Deze verkoopreferentie is al gebruikt. Controleer het overzicht Verkopen.',
    };
    return fail(messages[result.status] ?? 'Controleer de artikelen in de verkoop.', result.status === 'invalid' ? 400 : 409);
  }
  if (input.action === 'void') {
    const [sale] = await sql`SELECT public.market_pos_void(${seller}::uuid,${input.id}::uuid) AS status`;
    return sale.status === 'ok' ? reply({ ok: true }) : fail('Verkoop niet gevonden.', 404);
  }
  return fail('Ongeldige aanvraag.', 400);
}
