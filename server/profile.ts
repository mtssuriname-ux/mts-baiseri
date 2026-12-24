import { businessError, readBusiness, saveBusiness } from './business-profiles.js';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { districts } from '../src/catalog.js';
import { currentUser } from './auth.js';
import { username, usernameError, usernameTaken } from './usernames.js';

type Sql = NeonQueryFunction<false, false>;

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

function ownProfile(sql: Sql, owner: string) {
  return sql`SELECT u.id AS owner_id, u.name, n.username, coalesce(p.district,'') AS district,
    (u."emailVerified" AND NOT coalesce(u.banned,false)
      AND EXISTS (SELECT 1 FROM public.market_admins a WHERE a.user_id=u.id)) AS admin,
    CASE WHEN b.user_id IS NOT NULL THEN json_build_object('business_name', b.business_name,
      'phone', b.phone, 'facebook', b.facebook, 'website', b.website, 'whatsapp_enabled', b.whatsapp_enabled) END AS business
    FROM neon_auth."user" u LEFT JOIN public.market_public_names n ON n.owner_id=u.id::text
    LEFT JOIN public.market_profiles p ON p.owner_id=u.id::text
    LEFT JOIN public.market_business_profiles b ON b.user_id=u.id WHERE u.id=${owner}`;
}

export async function profile(request: Request, sql: Sql) {
  if (!['GET', 'POST'].includes(request.method)) return json({ message: 'Ongeldige aanvraag.' }, 405);
  const user = await currentUser(request);
  if (!user) return json({ message: 'Log in om je profiel te beheren.' }, 401);
  if (request.method === 'GET') {
    const [row] = await ownProfile(sql,user.id);
    return json(row ?? null);
  }

  const body = await request.json().catch(() => null);
  const district = body?.district;
  if (district !== '' && !districts.includes(district)) return json({ message: 'Kies een geldig district.' }, 400);

  const handle = body.username === undefined ? '' : username(body.username);
  const [current] = await ownProfile(sql,user.id);
  if (!current) return json({message:'Log opnieuw in.'},401);
  if (body.username !== undefined && !handle && body.username !== current.username)
    return json({message:usernameError},400);

  const business = body.business == null ? null : readBusiness(body.business);
  if (body.business != null && !business) return json({message:businessError},400);
  const updateBusiness = body.business === undefined ? [] : [saveBusiness(sql, user.id, business)];

  const updateDistrict = sql`
    INSERT INTO public.market_profiles(owner_id,name,district) VALUES(${user.id},${current.name},${district})
    ON CONFLICT(owner_id) DO UPDATE SET district=EXCLUDED.district,updated_at=now()
  `;
  try {
    if (handle && handle !== current.username) {
      await sql.transaction([
        sql`DELETE FROM public.market_usernames WHERE username=${handle} AND user_id IS NULL AND reserved_until<=now()`,
        sql`INSERT INTO public.market_usernames(username,user_id) VALUES(${handle},${user.id}::uuid)
             ON CONFLICT(user_id) DO UPDATE SET username=EXCLUDED.username`,
        updateDistrict, ...updateBusiness,
      ]);
    } else if (updateBusiness.length) await sql.transaction([updateDistrict, ...updateBusiness]);
    else await updateDistrict;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === '23505') return json({message:usernameTaken},409);
    throw error;
  }
  const [saved] = await ownProfile(sql,user.id);
  return json(saved);
}
