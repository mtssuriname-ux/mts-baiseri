import type { NeonQueryFunction } from '@neondatabase/serverless';

const sellerName = (sql: NeonQueryFunction<false, false>) => sql`
  COALESCE(
    CASE WHEN strpos(p.name, '@') = 0 THEN NULLIF(btrim(p.name), '') END,
    CASE WHEN strpos(u.name, '@') = 0 THEN NULLIF(btrim(u.name), '') END
  ) AS seller_name
`;

export const sellerJoins = (sql: NeonQueryFunction<false, false>) => sql`
  LEFT JOIN public.market_profiles p ON p.owner_id = l.owner_id
  LEFT JOIN neon_auth."user" u ON u.id = CASE
    WHEN l.owner_id ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN l.owner_id::uuid
  END
`;

export const sellerCardFields = (sql: NeonQueryFunction<false, false>) => sql`
  ${sellerName(sql)}, NULLIF(p.district, '') AS seller_district,
  (SELECT count(*)::int FROM public.listings sale
    WHERE sale.owner_id = l.owner_id AND sale.status = 'sold') AS sold_count,
  (SELECT count(*)::int FROM public.saved_sellers supporter WHERE supporter.seller_id = l.owner_id) AS plus_count
`;

export function listingWithSeller(sql: NeonQueryFunction<false, false>) {
  return sql`
    SELECT l.id, l.title, l.category, l.subcategory, l.price, l.negotiable,
      l.condition, l.district, l.payment, l.status, l.description, l.is_example AS demo, ${sellerName(sql)}
    FROM public.listings l
    ${sellerJoins(sql)}
  `;
}
