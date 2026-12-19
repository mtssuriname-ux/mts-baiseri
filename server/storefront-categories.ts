import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';
import { storefrontCategoryId } from '../src/marketplace.js';

type Sql = NeonQueryFunction<false, false>;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function storefrontCategories(request: Request, sql: Sql) {
  if (request.method !== 'GET' && request.method !== 'POST') return json({ message: 'Ongeldige aanvraag.' }, 405);
  const user = await currentUser(request);
  if (!user) return json({ message: 'Log in om je dienstcategorieën te beheren.' }, 401);
  if (request.method === 'GET') return json(await sql`
    SELECT id, name FROM public.market_service_categories
    WHERE user_id = ${user.id}::uuid ORDER BY lower(name), id
  `);

  const body = await request.json().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
  const id = body?.id;
  if (name.length < 2 || name.length > 40 || (id !== undefined && (typeof id !== 'string' || !storefrontCategoryId.test(id)))) {
    return json({ message: 'Kies een categorienaam van 2 tot 40 tekens.' }, 400);
  }
  try {
    const [saved] = id ? await sql`
      UPDATE public.market_service_categories SET name = ${name}
      WHERE user_id = ${user.id}::uuid AND id = ${id}::uuid RETURNING id, name
    ` : await sql`
      INSERT INTO public.market_service_categories (user_id, name)
      VALUES (${user.id}::uuid, ${name}) RETURNING id, name
    `;
    return saved ? json(saved, id ? 200 : 201) : json({ message: 'Categorie niet gevonden.' }, 404);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === '23505') {
      return json({ message: 'Je hebt al een categorie met deze naam.' }, 409);
    }
    throw error;
  }
}
