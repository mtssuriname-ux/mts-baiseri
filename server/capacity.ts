import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';

type Sql = NeonQueryFunction<false, false>;
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control':'no-store' } });
export const full = () => reply({ message: 'Je limiet is bereikt. Pauzeer een advertentie of vraag extra plaatsen aan via Mijn advertenties.' }, 409);

export async function capacity(request: Request, sql: Sql, admin: boolean) {
  const user = await currentUser(request);
  if (!user) return reply({message:'Log eerst in.'},401);
  if (!['GET','POST'].includes(request.method)) return reply({},405);
  const body = request.method === 'POST' ? await request.json().catch(() => null) : null;
  if (admin) {
    const [role] = await sql`SELECT 1 FROM public.market_moderators WHERE user_id=${user.id}`;
    if (!role) return reply({message:'Geen toegang.'},403);
    if (request.method === 'POST') {
      if (typeof body?.owner !== 'string' || typeof body.approve !== 'boolean' || typeof body.requested !== 'string' || body.owner === user.id)
        return reply({message:'Je kunt alleen aanvragen van anderen beoordelen.'},400);
      const [row] = await sql`UPDATE public.seller_capacity SET approved=${body.approve}, reviewer=${user.id},
        reviewed_at=now(), extra=extra + CASE WHEN ${body.approve} THEN 50 ELSE 0 END
        WHERE owner_id=${body.owner} AND reviewed_at IS NULL AND requested_at::text=${body.requested}
        RETURNING owner_id`;
      if (!row) return reply({message:'Deze aanvraag is al behandeld.'},409);
    }
    return reply(await sql`SELECT c.owner_id AS owner,c.requested_at::text AS requested,
      coalesce(p.name,u.name) AS name,s.used,s.capacity,s.verified
      FROM public.seller_capacity c JOIN neon_auth."user" u ON u.id::text=c.owner_id
      LEFT JOIN public.market_profiles p ON p.owner_id=c.owner_id
      CROSS JOIN LATERAL public.seller_slots(c.owner_id) s
      WHERE c.reviewed_at IS NULL ORDER BY c.requested_at LIMIT 100`);
  }
  if (request.method === 'POST') {
    if (body?.request !== true) return reply({},400);
    await sql`INSERT INTO public.seller_capacity(owner_id)
      SELECT ${user.id} FROM public.seller_slots(${user.id}) WHERE used>=capacity AND NOT declined
      ON CONFLICT(owner_id) DO UPDATE SET requested_at=now(), approved=null, reviewed_at=null, reviewer=null
      WHERE seller_capacity.reviewed_at IS NOT NULL AND
      (seller_capacity.approved OR seller_capacity.reviewed_at <= now()-interval '24 hours')`;
  }
  const [slots] = await sql`SELECT * FROM public.seller_slots(${user.id})`;
  return reply(slots);
}
