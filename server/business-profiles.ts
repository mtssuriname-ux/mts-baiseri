import { storeTraffic } from './site-traffic.js';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { conditions, districts } from '../src/catalog.js';
import { businessWhatsAppNumber, profileHandle, storefrontCategoryId, type BusinessInfo } from '../src/marketplace.js';
import { listingWithSeller } from './listing-names.js';
import { currentUser } from './auth.js';

type Sql = NeonQueryFunction<false, false>;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const limit = 18;

function publicUrl(value: string, facebook: boolean) {
  if (!value) return '';
  const url = new URL(value.startsWith('//') ? 'https:' + value : value.includes('://') ? value : 'https://' + value);
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.') ||
      (facebook && url.hostname !== 'facebook.com' && !url.hostname.endsWith('.facebook.com'))) throw new Error();
  return url.href;
}

export function readBusiness(value: unknown): BusinessInfo | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  if (data.confirmed !== true || (data.enable_whatsapp !== undefined && typeof data.enable_whatsapp !== 'boolean')) return null;
  const keys = ['business_name', 'phone', 'facebook', 'website'] as const;
  if (keys.some(key => typeof data[key] !== 'string')) return null;
  const [business_name, phone, facebook, website] = keys.map(key => (data[key] as string).trim());
  const digits = phone.replace(/\D/g, '');
  if (business_name.length < 2 || business_name.length > 80 ||
      (phone && (!/^\+?[\d ()-]{6,23}$/.test(phone) || digits.length < 6 || digits.length > 15)) ||
      (data.enable_whatsapp === true && !businessWhatsAppNumber(phone)) ||
      facebook.length > 300 || website.length > 300) return null;
  try {
    const result = { business_name, phone, whatsapp_enabled: data.enable_whatsapp as boolean | undefined, facebook: publicUrl(facebook, true), website: publicUrl(website, false) };
    return result.facebook.length > 300 || result.website.length > 300 ? null : result;
  } catch {
    return null;
  }
}

export const businessError = 'Controleer de bedrijfsnaam, het contactnummer, de links en je toestemming.';

export function saveBusiness(sql: Sql, owner: string, business: BusinessInfo | null) {
  if (!business) return sql`DELETE FROM public.market_business_profiles WHERE user_id = ${owner}::uuid`;
  return sql`
    INSERT INTO public.market_business_profiles (user_id, business_name, phone, facebook, website, whatsapp_enabled)
    VALUES (${owner}::uuid, ${business.business_name}, ${business.phone}, ${business.facebook}, ${business.website},
      coalesce(${business.whatsapp_enabled ?? null}::boolean, false))
    ON CONFLICT (user_id) DO UPDATE SET business_name=EXCLUDED.business_name, phone=EXCLUDED.phone,
      facebook=EXCLUDED.facebook, website=EXCLUDED.website,
      whatsapp_enabled=coalesce(${business.whatsapp_enabled ?? null}::boolean,
        market_business_profiles.phone=EXCLUDED.phone AND market_business_profiles.whatsapp_enabled)
  `;
}

function publicUsers(sql: Sql) {
  return sql`
    FROM public.market_public_names n
    JOIN neon_auth."user" u ON u.id::text = n.owner_id
    LEFT JOIN public.market_profiles p ON p.owner_id=n.owner_id
    LEFT JOIN public.market_business_profiles b ON b.user_id=u.id
  `;
}

const available = (sql: Sql) => sql`NOT coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires">now()),false)`;

export async function businessDirectory(request: Request, url: URL, sql: Sql) {
  if (request.method !== 'GET') return json({ message: 'Ongeldige aanvraag.' }, 405);
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
  const district = url.searchParams.get('district') ?? '';
  const after = url.searchParams.get('after') ?? '';
  if ((district && !districts.includes(district)) || (after && !profileHandle.test(after))) {
    return json({ message: 'Controleer de zoekfilters.' }, 400);
  }
  const rows = await sql`
    SELECT n.username, p.district, b.business_name,
      a.avatar_path IS NOT NULL AS avatar, coalesce(a.revision, 0) AS avatar_revision,
      (SELECT string_agg(DISTINCT l.subcategory, ', ' ORDER BY l.subcategory)
       FROM public.listings l WHERE l.owner_id=n.owner_id AND l.status='active'
         AND NOT l.is_example AND l.category='Diensten') AS specialties
    ${publicUsers(sql)}
    LEFT JOIN public.market_profile_appearance a ON a.user_id=u.id
    WHERE b.user_id IS NOT NULL AND ${available(sql)} AND n.username > ${after}
      AND (${district} = '' OR p.district = ${district} OR EXISTS (
        SELECT 1 FROM public.listings l WHERE l.owner_id=n.owner_id AND l.status='active'
          AND NOT l.is_example AND l.district=${district}
      ))
      AND (${q}='' OR public.market_search_matches(concat_ws(' ', b.business_name, n.username), ${q}, true)
        OR EXISTS (SELECT 1 FROM public.listings l WHERE l.owner_id=n.owner_id AND l.status='active'
          AND NOT l.is_example AND public.market_search_matches(concat_ws(' ',l.title,l.category,l.subcategory), ${q}, true)))
    ORDER BY n.username LIMIT ${limit + 1}
  `;
  return json({ items: rows.slice(0, limit), next: rows.length > limit ? rows[limit - 1].username : null });
}

export async function publicProfileShare(sql: Sql, username: string) {
  const [row] = await sql`
    SELECT coalesce(b.business_name, n.username) AS name, coalesce(a.bio, '') AS bio,
      a.avatar_path, a.cover_path, coalesce(a.revision, 0) AS revision
    ${publicUsers(sql)}
    LEFT JOIN public.market_profile_appearance a ON a.user_id=u.id
    WHERE n.username=${username} AND ${available(sql)}
  ` as { name: string; bio: string; avatar_path: string | null; cover_path: string | null; revision: number }[];
  return row;
}

export async function publicProfile(request: Request, url: URL, sql: Sql) {
  if (request.method !== 'GET') return json({ message: 'Ongeldige aanvraag.' }, 405);
  const username = (url.searchParams.get('username') ?? '').toLowerCase();
  const kind = url.searchParams.get('kind') ?? 'products';
  const after = url.searchParams.get('after');
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
  const condition = url.searchParams.get('condition') ?? '';
  const categoryId = url.searchParams.get('serviceCategory') || null;
  const services = kind === 'services';
  if (!profileHandle.test(username)) return json({ message: 'Profiel niet gevonden.' }, 404);
  if (!['products', 'services'].includes(kind) || (after && !uuid.test(after)) ||
      (condition && (services || !conditions.includes(condition))) ||
      (categoryId && (!services || !storefrontCategoryId.test(categoryId)))) {
    return json({ message: 'Controleer de zoekfilters.' }, 400);
  }
  const [row] = await sql`
    SELECT n.owner_id, n.username, p.district,
      coalesce(a.bio, '') AS bio, a.avatar_path IS NOT NULL AS avatar,
      a.cover_path IS NOT NULL AS cover, coalesce(a.revision, 0) AS revision,
      CASE WHEN b.user_id IS NOT NULL THEN json_build_object(
        'business_name', b.business_name, 'phone', b.phone, 'facebook', b.facebook, 'website', b.website, 'whatsapp_enabled', b.whatsapp_enabled
      ) END AS business,
      (SELECT l.id FROM public.listings l WHERE l.owner_id=n.owner_id AND l.status='active'
        AND NOT l.is_example ORDER BY l.created_at DESC, l.id DESC LIMIT 1) AS contact_listing
    ${publicUsers(sql)}
    LEFT JOIN public.market_profile_appearance a ON a.user_id=u.id
    WHERE n.username=${username} AND ${available(sql)}
  `;
  if (!row) return json({ message: 'Profiel niet gevonden.' }, 404);
  const scope = sql`l.owner_id=${row.owner_id} AND l.status='active' AND NOT l.is_example`;
  const filters = sql`${scope}
    AND (l.category='Diensten') = ${services}
    AND (${condition} = '' OR l.condition = ${condition})
    AND (${categoryId}::uuid IS NULL OR l.storefront_category_id = ${categoryId}::uuid)
    AND (${q} = '' OR public.market_search_matches(CASE WHEN l.category='Diensten'
      THEN concat_ws(' ', l.title, l.description)
      ELSE concat_ws(' ', l.title, l.category, l.subcategory, l.description) END, ${q}, true))`;
  const [rows, [count], serviceCategories, shopTraffic] = await Promise.all([
    sql`
      ${listingWithSeller(sql, services, !services)}
      WHERE ${filters} AND (${after}::uuid IS NULL OR l.id < ${after}::uuid)
      ORDER BY l.id DESC LIMIT ${limit + 1}
    `,
    sql`SELECT count(*) FILTER (WHERE ${filters})::int AS total,
        count(*) FILTER (WHERE l.category <> 'Diensten')::int AS products,
        count(*) FILTER (WHERE l.category = 'Diensten')::int AS services
      FROM public.listings l WHERE ${scope}`,
    services ? sql`
      SELECT c.id, c.name FROM public.market_service_categories c
      WHERE c.user_id = ${row.owner_id}::uuid AND EXISTS (
        SELECT 1 FROM public.listings l WHERE ${scope} AND l.storefront_category_id = c.id
      )
      ORDER BY lower(c.name), c.id
    ` : [],
    url.searchParams.get('ownerTraffic') === '1'
      ? currentUser(request).then(user => user?.id === row.owner_id ? storeTraffic(sql, row.owner_id) : null).catch(() => null)
      : null,
  ]);
  return json({
    username: row.username, district: row.district, business: row.business, contact_listing: row.contact_listing,
    appearance: { bio: row.bio, avatar: row.avatar, cover: row.cover, revision: row.revision },
    items: rows.slice(0, limit), next: rows.length > limit ? rows[limit - 1].id : null,
    total: count.total, counts: { products: count.products, services: count.services }, serviceCategories, shopTraffic,
    sellerIntakeLimited: process.env.BAISERI_SELLER_INTAKE_LIMITED === 'true',
  });
}
