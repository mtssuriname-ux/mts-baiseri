import { getExchangeRate } from './exchange-rate.js';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { categories, discoveryPageSize, districts } from '../src/catalog.js';
import { currentUser } from './auth.js';
import { listingWithSeller } from './listing-names.js';

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const privateJson = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const publicJson = (data: unknown) =>
  Response.json(data, { headers: { 'cache-control': 'no-store', 'x-baiseri-offline': 'public' } });

export async function discovery(request: Request, url: URL, sql: NeonQueryFunction<false, false>) {
  const params = url.searchParams;
  const action = params.get('action');
  const sort = params.get('sort') || 'recent';
  const test = params.get('test') === '1';
  const demo = params.get('demo') === '1';
  if (demo && (test || !['recent', 'deals'].includes(sort))) {
    return privateJson({ message: 'Dit filter is niet beschikbaar voor voorbeeldadvertenties.' }, 400);
  }
  const mine = action === 'mine-page';
  if (demo && (test || mine || !['recent', 'deals'].includes(sort))) {
    return privateJson({ message: 'Ongeldig filter.' }, 400);
  }
  const isPrivate = mine || test || action === 'discovery-test-access' || sort === 'personal';
  const user = isPrivate ? await currentUser(request) : null;
  if (isPrivate && !user) return privateJson({ message: 'Log in om deze advertenties te bekijken.' }, 401);
  if (mine && (test || sort !== 'recent')) return privateJson({ message: 'Ongeldig filter.' }, 400);
  if (action === 'discovery-test-access') {
    const [row] = await sql`SELECT EXISTS (
      SELECT 1 FROM public.discovery_test_listings WHERE owner_id = ${user!.id} AND NOT public_demo
    ) AS available`;
    return privateJson(row);
  }
  if (action === 'discovery-history') {
    const ids = (params.get('ids') ?? '').split(',');
    if (ids.length > 12 || !ids.every(id => uuid.test(id))) return privateJson({ message: 'Ongeldige advertenties.' }, 400);
    const items = await sql`
      ${listingWithSeller(sql)}
      WHERE l.status = 'active' AND l.id = ANY(${ids}::uuid[])
      ORDER BY array_position(${ids}::uuid[], l.id)
    `;
    return privateJson(items);
  }

  const q = (params.get('q') ?? '').trim().slice(0, 100);
  const district = params.get('district') ?? '';
  const category = params.get('category') ?? '';
  const kind = params.get('kind') ?? '';
  if ((district && !districts.includes(district)) || (category && !Object.hasOwn(categories, category)) ||
    !['recent', 'popular', 'deals', 'personal'].includes(sort) || !['', 'products', 'services'].includes(kind)) {
    return privateJson({ message: 'Controleer de zoekfilters.' }, 400);
  }

  const cursor = params.get('after');
  const [score, created, id] = cursor?.split('_') ?? ['0', '1970-01-01T00:00:00Z', '00000000-0000-0000-0000-000000000000'];
  if (!/^\d{1,10}$/.test(score) || !created || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/.test(created) ||
    !Number.isFinite(Date.parse(created)) || !id || !uuid.test(id)) {
    return privateJson({ message: 'Ongeldige paginacursor.' }, 400);
  }

  const source = test || demo ? sql`
    SELECT id, title, category, subcategory, price, 'SRD' AS currency, negotiable, condition, district, payment, description,
      'active' AS status, NULL AS seller_name, created_at, TRUE AS test, ${demo}::boolean AS demo, photo_key
    FROM public.discovery_test_listings fixture
    WHERE ${demo ? sql`public_demo AND NOT EXISTS (SELECT 1 FROM public.listings WHERE id = fixture.id)` : sql`owner_id = ${user!.id} AND NOT public_demo`}
  ` : sql`
    SELECT current_listings.*, l.created_at, FALSE AS test, NULL AS photo_key,
      ${mine ? sql`(SELECT CASE WHEN d.confirmed_at IS NULL THEN 'pending' ELSE 'confirmed' END
        FROM public.market_deals d WHERE d.listing_id=l.id)` : sql`NULL`} AS deal_state
    FROM public.listings l JOIN (${listingWithSeller(sql, mine)}) current_listings USING (id)
    WHERE ${mine ? sql`l.owner_id = ${user!.id} AND l.status <> 'removed'` : sql`l.status = 'active'`}
  `;
  const ranking = sort === 'popular' ? sql`(
    SELECT count(*)::int FROM public.saved_listings s
    WHERE s.listing_id = l.id AND s.saved_at >= now() - interval '30 days'
  )` : mine ? sql`0` : sql`CASE WHEN l.demo THEN 0 ELSE 1 END`;
  const interest = sort === 'personal' ? sql`AND EXISTS (
    SELECT 1 FROM public.saved_listings s JOIN public.listings saved ON saved.id = s.listing_id
    WHERE s.user_id = ${user!.id} AND saved.category = l.category AND saved.id <> l.id
  )` : sql``;
  const limit = Math.min(discoveryPageSize, Math.max(1, Number.parseInt(params.get('limit') ?? '', 10) || discoveryPageSize));
  const rate = sort === 'deals' ? await getExchangeRate() : null;
  const rows = await sql`
    WITH candidates AS (
      SELECT l.*, ${ranking} AS score
      FROM (${source}) l
      WHERE (${district} = '' OR l.district = ${district})
        AND (${category} = '' OR l.category = ${category})
        AND (${kind} = '' OR (l.category = 'Diensten') = (${kind} = 'services'))
        AND (${q} = '' OR public.market_search_matches(concat_ws(' ', l.title, l.category, l.subcategory), ${q}, true))
        AND (${sort} <> 'deals' OR CASE l.currency WHEN 'USD' THEN l.price * ${rate?.srdPerUsd ?? null}::numeric WHEN 'EUR' THEN l.price * ${rate?.srdPerEur ?? null}::numeric ELSE l.price END < 500)
        ${interest}
    )
    SELECT candidates.*, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_date
    FROM candidates
    WHERE (${sort} <> 'popular' OR score > 0)
      AND (${cursor}::text IS NULL OR (score, created_at, id) < (${score}::int, ${created}::timestamptz, ${id}::uuid))
    ORDER BY score DESC, created_at DESC, id DESC LIMIT ${limit + 1}
  `;
  const last = rows[limit - 1];
  const data = {
    items: rows.slice(0, limit).map(({ score, cursor_date, created_at, ...item }) => item),
    next: rows.length > limit ? [last.score, last.cursor_date, last.id].join('_') : null,
  };
  return isPrivate ? privateJson(data) : publicJson(data);
}
