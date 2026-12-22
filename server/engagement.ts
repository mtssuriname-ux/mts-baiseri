import { createHash } from 'node:crypto';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function recordListingView(request: Request, sql: NeonQueryFunction<false, false>) {
  if (request.headers.get('dnt') === '1' || request.headers.get('sec-gpc') === '1' ||
      /bot|crawler|spider|preview/i.test(request.headers.get('user-agent') ?? '')) return json({});
  const { id, browser } = await request.json().catch(() => ({})) ?? {};
  if (typeof id !== 'string' || !uuid.test(id) || typeof browser !== 'string' || !uuid.test(browser)) {
    return json({ message: 'Ongeldige advertentie.' }, 400);
  }
  const user = request.headers.has('cookie') ? await currentUser(request) : null;
  const viewer = user ? `account:${user.id}` : `browser:${browser.toLowerCase()}`;
  const key = createHash('sha256').update(`${id.toLowerCase()}:${viewer}`).digest('hex');
  const [result] = await sql`
    WITH target AS (
      SELECT id, view_count FROM public.listings WHERE id = ${id} AND status = 'active'
        AND NOT is_example AND owner_id IS DISTINCT FROM ${user?.id ?? null}
      FOR NO KEY UPDATE
    ), first_view AS (
      INSERT INTO public.listing_viewers (listing_id, viewer_key)
      SELECT id, ${key} FROM target
      ON CONFLICT DO NOTHING RETURNING listing_id
    ), updated AS (
      UPDATE public.listings l SET view_count = l.view_count + 1
      FROM first_view v WHERE l.id = v.listing_id RETURNING l.view_count
    )
    SELECT view_count FROM updated
    UNION ALL
    SELECT view_count FROM target WHERE NOT EXISTS (SELECT 1 FROM updated)
  `;
  return json(result ?? {});
}
