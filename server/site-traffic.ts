import type { NeonQueryFunction } from '@neondatabase/serverless';

type Sql = NeonQueryFunction<false, false>;
const visitorId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const productionHosts = new Set(['www.sukufeni.com', 'sukufeni.com', 'mts-baiseri.vercel.app']);

export async function recordSiteView(request: Request, url: URL, sql: Sql) {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (!productionHosts.has(url.hostname) || /bot|crawler|spider|preview/i.test(request.headers.get('user-agent') ?? '')) {
    return new Response(null, { status: 204 });
  }
  const input = await request.json().catch(() => null);
  if (typeof input?.visitor !== 'string' || !visitorId.test(input.visitor)) {
    return new Response(null, { status: 400 });
  }
  await sql`INSERT INTO public.market_site_traffic AS traffic (day, visitor)
    VALUES ((now() AT TIME ZONE 'America/Paramaribo')::date, ${input.visitor}::uuid)
    ON CONFLICT (day, visitor) DO UPDATE SET views = traffic.views + 1
    WHERE traffic.views < 300`;
  return new Response(null, { status: 204 });
}

export async function siteTraffic(sql: Sql, days: 7 | 30) {
  const [result] = await sql`
    WITH period AS (
      SELECT (now() AT TIME ZONE 'America/Paramaribo')::date AS today
    ), traffic AS (
      SELECT t.day, t.visitor, t.views FROM public.market_site_traffic t CROSS JOIN period w
      WHERE t.day BETWEEN w.today - (${days}::int - 1) AND w.today
    ), daily AS (
      SELECT day, count(*)::int AS visitors, sum(views)::float8 AS views
      FROM traffic GROUP BY day
    )
    SELECT count(DISTINCT visitor)::int AS visitors, coalesce(sum(views),0)::float8 AS views,
      coalesce((SELECT json_agg(daily ORDER BY day DESC) FROM daily), '[]'::json) AS daily
    FROM traffic`;
  return result;
}
