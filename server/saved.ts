import { listingWithSeller, sellerCardFields, sellerJoins } from './listing-names.js';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function saved(request: Request, url: URL, action: string, sql: NeonQueryFunction<false, false>) {
  const user = await currentUser(request);
  if (!user) return json({ message: 'Log in om advertenties en verkopers op te slaan.' }, 401);
  const viewer = user.id;
  if (request.method === 'POST' && action === 'saved') {
    const body = await request.json().catch(() => null);
    if (typeof body?.id !== 'string' || !uuid.test(body.id) ||
        !['listing', 'seller'].includes(body.kind) || typeof body.saved !== 'boolean') {
      return json({ message: 'Ongeldige aanvraag.' }, 400);
    }
    const { id, kind } = body;
    if (!body.saved) {
      if (kind === 'listing') await sql`DELETE FROM public.saved_listings WHERE user_id = ${viewer} AND listing_id = ${id}`;
      else await sql`
        DELETE FROM public.saved_sellers s USING public.listings l
        WHERE s.user_id = ${viewer} AND l.id = ${id} AND s.seller_id = l.owner_id
      `;
      return json({ saved: false });
    }
    const [target] = kind === 'listing' ? await sql`
      WITH target AS (SELECT id FROM public.listings WHERE id = ${id} AND status = 'active' AND owner_id <> ${viewer}),
      inserted AS (INSERT INTO public.saved_listings (user_id, listing_id) SELECT ${viewer}, id FROM target ON CONFLICT DO NOTHING)
      SELECT id FROM target
    ` : await sql`
      WITH target AS (SELECT id, owner_id FROM public.listings WHERE id = ${id} AND status = 'active' AND owner_id <> ${viewer}),
      inserted AS (INSERT INTO public.saved_sellers (user_id, seller_id, listing_id) SELECT ${viewer}, owner_id, id FROM target ON CONFLICT DO NOTHING)
      SELECT id FROM target
    `;
    return target ? json({ saved: true }) : json({ message: 'Deze advertentie is niet beschikbaar om op te slaan.' }, 404);
  }
  if (request.method !== 'GET') return json({ message: 'Ongeldige aanvraag.' }, 405);

  if (action === 'saved') {
    const [listings, sellers] = await Promise.all([
      sql`
        SELECT s.listing_id AS id, CASE WHEN l.status = 'active' THEN l.title END AS title,
          CASE WHEN l.status = 'active' THEN l.seller_name END AS seller_name
        FROM public.saved_listings s JOIN public.listings source ON source.id = s.listing_id
        JOIN (${listingWithSeller(sql)}) l ON l.id = s.listing_id
        WHERE s.user_id = ${viewer} AND source.owner_id <> ${viewer} ORDER BY s.saved_at DESC
      `,
      sql`
        SELECT s.listing_id AS id, ${sellerCardFields(sql)}
        FROM public.saved_sellers s JOIN public.listings l ON l.id = s.listing_id
        ${sellerJoins(sql)}
        WHERE s.user_id = ${viewer} ORDER BY s.saved_at DESC
      `,
    ]);
    return json({ listings, sellers });
  }

  if (action === 'feed-state') {
    const ids = (url.searchParams.get('ids') ?? '').split(',');
    if (ids.length > 50 || !ids.every(id => uuid.test(id))) return json({ message: 'Ongeldige advertenties.' }, 400);
    return json(await sql`
      SELECT l.id, l.owner_id = ${viewer} AS own, s.listing_id IS NOT NULL AS saved
      FROM public.listings l LEFT JOIN public.saved_listings s ON s.listing_id = l.id AND s.user_id = ${viewer}
      WHERE l.id = ANY(${ids}::uuid[]) AND l.status = 'active'
    `);
  }

  const id = url.searchParams.get('id') ?? '';
  if (!uuid.test(id)) return json({ message: 'Advertentie niet gevonden.' }, 404);
  if (action === 'saved-state') {
    const [state] = await sql`
      SELECT l.owner_id = ${viewer} AS own,
        EXISTS (SELECT 1 FROM public.saved_listings WHERE user_id = ${viewer} AND listing_id = l.id) AS listing,
        EXISTS (SELECT 1 FROM public.saved_sellers WHERE user_id = ${viewer} AND seller_id = l.owner_id) AS seller
      FROM public.listings l WHERE l.id = ${id} AND l.status = 'active'
    `;
    return state ? json(state) : json({ message: 'Advertentie niet gevonden.' }, 404);
  }
  return json(await sql`
    ${listingWithSeller(sql)}
    JOIN public.saved_sellers s ON l.owner_id = s.seller_id
    WHERE s.user_id = ${viewer} AND s.listing_id = ${id} AND l.status = 'active'
    ORDER BY l.created_at DESC LIMIT 50
  `);
}
