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

export function listingWithSeller(sql: NeonQueryFunction<false, false>, includeStorefrontCategory = false, includePickup = false) {
  return sql`
    SELECT l.id, l.title, l.category, l.subcategory, l.price, l.currency, l.price_mode, l.negotiable,
      l.condition, l.district, l.payment, l.status, l.description, l.seller_note, l.view_count, l.is_example AS demo, seller.username AS seller_name,
      (l.photo_path NOT LIKE 'service-no-photo/%') AS has_photo
      ${includeStorefrontCategory ? sql`, l.storefront_category_id` : sql``}
      ${includePickup ? sql`, (SELECT i.stock-i.reserved
        FROM public.market_pos_items i JOIN public.market_seller_module_requests m ON m.user_id=i.owner_id
          AND m.module='inventory' AND m.decision='approved'
        JOIN public.market_business_profiles b ON b.user_id=i.owner_id
        WHERE i.source_listing_id=l.id AND i.owner_id::text=l.owner_id AND i.active AND i.online_ordering) AS pickup_available` : sql``}
    FROM public.listings l
    ${sellerJoins(sql)}
  `;
}
