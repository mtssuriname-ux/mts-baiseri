import type { NeonQueryFunction } from '@neondatabase/serverless';

export function listingWithSeller(sql: NeonQueryFunction<false, false>) {
  return sql`
    SELECT l.id, l.title, l.category, l.subcategory, l.price, l.negotiable,
      l.condition, l.district, l.payment, l.status, l.description,
      COALESCE(
        CASE WHEN strpos(p.name, '@') = 0 THEN NULLIF(btrim(p.name), '') END,
        CASE WHEN strpos(u.name, '@') = 0 THEN NULLIF(btrim(u.name), '') END
      ) AS seller_name
    FROM public.listings l
    LEFT JOIN public.market_profiles p ON p.owner_id = l.owner_id
    LEFT JOIN neon_auth."user" u ON u.id = CASE
      WHEN l.owner_id ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN l.owner_id::uuid
    END
  `;
}
