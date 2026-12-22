import { neon } from '@neondatabase/serverless';
import { isCurrentRate, isRateAmount, type ExchangeRate } from '../src/currency.js';

// Use the same public request that CME's home page uses to fill its cash-rate table.
const cmeOrigins = ['https://www.cme.sr', 'https://cme.sr'];
const cmePath = '/Home/GetTodaysExchangeRates/?BusinessDate=2016-07-25';
const refreshInterval = 15 * 60 * 1000;
let cached: ExchangeRate | null = null;
let nextAttempt = 0;
let pending: Promise<ExchangeRate | null> | undefined;

function cashRate(value: unknown) {
  const amount = typeof value === 'string' ? Number(value.trim().replace(',', '.')) : value;
  return isRateAmount(amount) ? Math.round(amount * 100) / 100 || null : null;
}

function readObservation(value: unknown): ExchangeRate | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const stamp = typeof row.BusinessDate === 'string' ? row.BusinessDate.trim() : '';
  const time = typeof row.UpdatedTime === 'string' ? row.UpdatedTime.trim() : '';
  // The public feed publishes this business date and time in Paramaribo.
  if (!stamp || !time) return null;
  const date = new Date(stamp + ' ' + time + ' GMT-0300');
  if (!Number.isFinite(date.getTime())) return null;
  const rate: ExchangeRate = {
    srdPerUsd: cashRate(row.SaleUsdExchangeRate), srdPerEur: cashRate(row.SaleEuroExchangeRate),
    observedAt: date.toISOString(), source: 'CME', basis: 'cash-sell',
  };
  return isCurrentRate(rate) ? rate : null;
}

async function fetchCme(origin: string) {
  const response = await fetch(origin + cmePath, {
    method: 'POST', body: '{}', redirect: 'error',
    headers: {
      Accept: 'application/json', 'Content-Type': 'application/json; charset=utf-8',
      'X-Requested-With': 'XMLHttpRequest', Referer: origin + '/',
    },
    signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const payload: unknown = await response.json().catch(() => { throw new Error('expected JSON'); });
  const latest = (Array.isArray(payload) ? payload : [payload]).reduce<ExchangeRate | null>((best, row) => {
    const rate = readObservation(row);
    return rate && (!best || rate.observedAt > best.observedAt) ? rate : best;
  }, null);
  if (!latest) throw new Error('missing or expired cash sale rates');
  return latest;
}

async function fetchSaleRates() {
  const failures: string[] = [];
  for (const origin of cmeOrigins) {
    try { return await fetchCme(origin); }
    catch (reason) { failures.push(new URL(origin).hostname + ' ' + (reason instanceof Error ? reason.message : 'request failed')); }
  }
  console.warn('CME cash sale rate unavailable: ' + failures.join('; '));
  return null;
}

async function savedCmeRate(live: ExchangeRate | null) {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const sql = neon(url);
  try {
    if (live) {
      await sql`INSERT INTO public.market_cme_cash_rate (srd_per_usd,srd_per_eur,observed_at)
        VALUES (${live.srdPerUsd},${live.srdPerEur},${live.observedAt}::timestamptz)
        ON CONFLICT (singleton) DO UPDATE SET srd_per_usd=EXCLUDED.srd_per_usd, srd_per_eur=EXCLUDED.srd_per_eur,
          observed_at=EXCLUDED.observed_at
        WHERE market_cme_cash_rate.observed_at <= EXCLUDED.observed_at`;
      return null;
    }
    const [row] = await sql`SELECT srd_per_usd::float8 AS "srdPerUsd", srd_per_eur::float8 AS "srdPerEur",
      observed_at AS "observedAt" FROM public.market_cme_cash_rate`;
    if (!row) return null;
    const saved = { ...row, observedAt: new Date(row.observedAt).toISOString(), source: 'CME', basis: 'cash-sell' };
    return isCurrentRate(saved) ? saved : null;
  } catch {
    // Direct rates remain usable when the database is unavailable.
    return null;
  }
}

export function getExchangeRate(): Promise<ExchangeRate | null> {
  if (pending) return pending;
  if (Date.now() < nextAttempt) return Promise.resolve(isCurrentRate(cached) ? cached : null);
  pending = (async () => {
    const live = await fetchSaleRates();
    if (live) {
      await savedCmeRate(live);
      cached = live;
      nextAttempt = Date.now() + refreshInterval;
    } else {
      const saved = await savedCmeRate(null);
      if (saved && (!cached || saved.observedAt >= cached.observedAt)) cached = saved;
      nextAttempt = Date.now() + 60_000;
    }
    return isCurrentRate(cached) ? cached : null;
  })().finally(() => { pending = undefined; });
  return pending;
}

export async function exchangeRateResponse() {
  const rate = await getExchangeRate();
  return Response.json({ rate }, { headers: {
    'cache-control': rate ? 'public, max-age=300' : 'no-store',
    'vercel-cdn-cache-control': rate ? 'public, s-maxage=600' : 'no-store',
  } });
}
