import type { NeonQueryFunction } from '@neondatabase/serverless';
import { isSellerModule, type ModuleRequests } from '../src/sellerModules.js';
import { currentUser } from './auth.js';

type Sql = NeonQueryFunction<false, false>;
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function sellerModuleRequests(request: Request, sql: Sql) {
  if (request.method !== 'GET' && request.method !== 'POST') return reply({}, 405);
  const user = await currentUser(request);
  if (!user) return reply({ message: 'Log eerst in.' }, 401);

  const [business] = await sql`SELECT 1 FROM public.market_business_profiles b
    JOIN neon_auth."user" u ON u.id=b.user_id
    WHERE b.user_id=${user.id}::uuid
      AND NOT coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires">now()), false)`;
  if (!business) return reply({ message: 'Je hebt een bedrijfsprofiel nodig om modules aan te vragen.' }, 403);

  if (request.method === 'POST') {
    const input = await request.json().catch(() => null);
    if (!isSellerModule(input?.module)) return reply({ message: 'Kies een geldige module.' }, 400);
    await sql`INSERT INTO public.market_seller_module_requests (user_id, module)
      SELECT user_id, ${input.module} FROM public.market_business_profiles
      WHERE user_id=${user.id}::uuid ON CONFLICT (user_id, module) DO NOTHING`;
  }

  const rows = await sql`SELECT module, reviewed_at FROM public.market_seller_module_requests WHERE user_id=${user.id}::uuid`;
  const result: ModuleRequests = {};
  for (const row of rows) {
    if (isSellerModule(row.module)) result[row.module] = row.reviewed_at ? 'reviewed' : 'pending';
  }
  return reply(result);
}

export function pendingSellerModules(sql: Sql) {
  return sql`SELECT r.user_id AS id, r.module, b.business_name AS name, n.username
    FROM public.market_seller_module_requests r
    JOIN public.market_business_profiles b ON b.user_id=r.user_id
    LEFT JOIN public.market_public_names n ON n.owner_id=r.user_id::text
    WHERE r.reviewed_at IS NULL ORDER BY r.requested_at, r.user_id, r.module LIMIT 100`;
}
