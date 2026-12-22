import { getExchangeRate } from './exchange-rate.js';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { categories } from '../src/catalog.js';
import { photoSubjects } from '../src/photo-market.js';
import { currentUser } from './auth.js';

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'cache-control':'no-store' } });

export async function photoMarket(request: Request, url: URL, sql: NeonQueryFunction<false,false>) {
  if (request.method !== 'GET') return json({message:'Ongeldige aanvraag.'},405);
  const query = (url.searchParams.get('q') ?? '').normalize('NFC').trim().slice(0,100);
  const selected = url.searchParams.get('category') ?? '';
  if ((selected && !Object.hasOwn(categories,selected)) || !/[\p{L}\p{N}]{2}/u.test(query))
    return json({message:'Vul in welk artikel je wilt vergelijken.'},400);

  const group = photoSubjects.find(item => (!selected || item.category === selected) &&
    item.terms.includes(query.toLowerCase()));
  const category = selected || group?.category || '';
  const terms = group?.terms ?? [query];
  const [viewer, rate] = await Promise.all([currentUser(request), getExchangeRate()]);
  const [result] = await sql`
    WITH comparable AS (
      SELECT id,title,price::float8,currency,condition,district,
        CASE currency WHEN 'USD' THEN price * ${rate?.srdPerUsd ?? null}::numeric WHEN 'EUR' THEN price * ${rate?.srdPerEur ?? null}::numeric ELSE price END AS price_srd
      FROM public.listings l
      WHERE status='active' AND NOT is_example AND price>0
        AND (${category}='' OR l.category=${category})
        AND l.owner_id IS DISTINCT FROM ${viewer?.id ?? null}::text
        AND EXISTS (
          SELECT FROM unnest(${terms}::text[]) word(term)
          WHERE public.market_search_matches(concat_ws(' ',l.title,l.subcategory),word.term)
        )
      ORDER BY l.created_at DESC,l.id DESC LIMIT 30
    ), matches AS (
      SELECT r.id,r.query,r.category,r.district,r.owner_id,r.created_at
      FROM public.search_requests r
      WHERE r.closed_as IS NULL AND r.expires_at>now() AND public.safe_market_query(r.query)
        AND (${category}='' OR r.category='' OR r.category=${category})
        AND r.owner_id IS DISTINCT FROM ${viewer?.id ?? null}::text
        AND NOT public.market_chat_blocked(r.owner_id,${viewer?.id ?? null}::text)
        AND (
          EXISTS (
            SELECT FROM unnest(${terms}::text[]) word(term)
            WHERE public.market_search_matches(r.query,word.term)
          )
          OR public.market_search_matches(${query},r.query)
        )
    )
    SELECT
      (SELECT json_build_object('count',count(price_srd)::int,'low',min(price_srd),'high',max(price_srd),
        'median',percentile_cont(.5) WITHIN GROUP(ORDER BY price_srd)) FROM comparable) AS prices,
      coalesce((SELECT json_agg(c) FROM (SELECT id,title,price,currency,condition,district FROM comparable LIMIT 6) c),'[]'::json) AS listings,
      (SELECT count(DISTINCT owner_id)::int FROM matches) AS interested,
      coalesce((SELECT json_agg(m) FROM (
        SELECT id,query,category,district FROM matches ORDER BY created_at DESC,id DESC LIMIT 8
      ) m),'[]'::json) AS opportunities
  `;
  return json(result);
}
