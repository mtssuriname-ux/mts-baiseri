import type { NeonQueryFunction } from '@neondatabase/serverless';
import { districts } from '../src/catalog.js';
import { currentUser } from './auth.js';

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function profile(request: Request, sql: NeonQueryFunction<false, false>) {
  if (!['GET', 'POST'].includes(request.method)) return json({ message: 'Ongeldige aanvraag.' }, 405);
  const user = await currentUser(request);
  if (!user) return json({ message: 'Log in om je profiel te beheren.' }, 401);
  if (request.method === 'GET') {
    const [row] = await sql`SELECT name, district FROM public.market_profiles WHERE owner_id = ${user.id}`;
    return json(row ?? null);
  }
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
  const district = body?.district;
  if (name.length < 2 || name.length > 60 || (district !== '' && !districts.includes(district))) {
    return json({ message: 'Vul een naam van 2 tot 60 tekens en een geldig district in.' }, 400);
  }
  const [row] = await sql`
    INSERT INTO public.market_profiles (owner_id, name, district) VALUES (${user.id}, ${name}, ${district})
    ON CONFLICT (owner_id) DO UPDATE SET name = EXCLUDED.name, district = EXCLUDED.district, updated_at = now()
    RETURNING name, district
  `;
  return json(row);
}
