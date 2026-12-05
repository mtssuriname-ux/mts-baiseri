import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function notifications(request: Request, sql: NeonQueryFunction<false, false>) {
  if (request.method !== 'GET' && request.method !== 'POST') return json({ message: 'Ongeldige aanvraag.' }, 405);
  const user = await currentUser(request);
  if (!user) return json({ message: 'Log in om je meldingen te bekijken.' }, 401);
  if (request.method === 'GET') {
    // Reconcile a request and listing committed concurrently after their triggers took snapshots.
    return json(await sql.transaction([
      sql`
        INSERT INTO public.search_match_notifications (request_id, listing_id)
        SELECT r.id, l.id FROM public.search_requests r JOIN public.listings l
          ON public.matches_search_request(r, l)
        WHERE r.owner_id = ${user.id} AND r.closed_as IS NULL
        ON CONFLICT (request_id, listing_id) DO NOTHING
      `,
      sql`
        SELECT n.id, n.listing_id, n.read_at, n.created_at, r.query, l.title
        FROM public.search_match_notifications n
        JOIN public.search_requests r ON r.id = n.request_id
        JOIN public.listings l ON l.id = n.listing_id
        WHERE r.owner_id = ${user.id} AND public.matches_search_request(r, l)
        ORDER BY n.created_at DESC, n.id DESC LIMIT 100
      `,
    ]).then(([, rows]) => rows));
  }

  const body = await request.json().catch(() => null);
  if (typeof body?.id !== 'string' || !uuid.test(body.id)) return json({ message: 'Ongeldige melding.' }, 400);
  const [updated] = await sql`
    UPDATE public.search_match_notifications n SET read_at = COALESCE(n.read_at, now())
    FROM public.search_requests r WHERE r.id = n.request_id AND r.owner_id = ${user.id} AND n.id = ${body.id}
    RETURNING n.id, n.read_at
  `;
  return updated ? json(updated) : json({ message: 'Melding niet gevonden.' }, 404);
}
