import type { NeonQueryFunction } from '@neondatabase/serverless';

export const sellerJoins = (sql: NeonQueryFunction<false, false>) => sql`
  LEFT JOIN public.market_profiles p ON p.owner_id = l.owner_id
  LEFT JOIN public.market_public_names seller ON seller.owner_id = l.owner_id
`;

export const sellerCardFields = (sql: NeonQueryFunction<false, false>) => sql`
  seller.username AS seller_name, NULLIF(p.district, '') AS seller_district,
  (SELECT count(*)::int FROM public.listings sale JOIN public.market_deals d ON d.listing_id=sale.id
    WHERE sale.owner_id = l.owner_id AND d.confirmed_at IS NOT NULL AND NOT sale.is_example) AS sold_count,
  (SELECT count(*)::int FROM public.saved_sellers supporter WHERE supporter.seller_id = l.owner_id) AS plus_count,
  (SELECT count(*)::int FROM public.market_reviews r WHERE r.seller_review AND r.recipient = l.owner_id) AS rating_count,
  (SELECT round(avg(r.stars), 1)::float FROM public.market_reviews r WHERE r.seller_review AND r.recipient = l.owner_id) AS rating_average
`;

export function listingWithSeller(sql: NeonQueryFunction<false, false>, includeStorefrontCategory = false) {
  return sql`
    SELECT l.id, l.title, l.category, l.subcategory, l.price, l.currency, l.price_mode, l.negotiable,
      l.condition, l.district, l.payment, l.status, l.description, l.seller_note, l.view_count, l.is_example AS demo, seller.username AS seller_name,
      (l.photo_path NOT LIKE 'service-no-photo/%') AS has_photo
      ${includeStorefrontCategory ? sql`, l.storefront_category_id` : sql``}
    FROM public.listings l
    ${sellerJoins(sql)}
  `;
}
