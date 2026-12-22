import { isCurrentRate, isRateAmount, type ExchangeRate } from '../src/currency.js';

// Use the same public request that CME's home page uses to fill its cash-rate table.
const cmeOrigin = 'https://www.cme.sr';
const cmeUrl = cmeOrigin + '/Home/GetTodaysExchangeRates/?BusinessDate=2016-07-25';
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

async function fetchCme() {
  const response = await fetch(cmeUrl, {
    method: 'POST', body: '', redirect: 'error',
    headers: {
      Accept: 'application/json', 'Content-Type': 'application/json; charset=utf-8',
      'X-Requested-With': 'XMLHttpRequest', Referer: cmeOrigin + '/',
    },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error('CME unavailable');
  const payload: unknown = await response.json();
  const latest = (Array.isArray(payload) ? payload : [payload]).reduce<ExchangeRate | null>((best, row) => {
    const rate = readObservation(row);
    return rate && (!best || rate.observedAt > best.observedAt) ? rate : best;
  }, null);
  if (!latest) throw new Error('CME sale rates unavailable');
  return latest;
}

export function getExchangeRate(): Promise<ExchangeRate | null> {
  if (pending) return pending;
  if (Date.now() < nextAttempt) return Promise.resolve(isCurrentRate(cached) ? cached : null);
  pending = fetchCme().then(rate => {
    cached = rate;
    nextAttempt = Date.now() + refreshInterval;
    return rate;
  }).catch(() => {
    nextAttempt = Date.now() + 60_000;
    return isCurrentRate(cached) ? cached : null;
  }).finally(() => { pending = undefined; });
  return pending;
}

export async function exchangeRateResponse() {
  const rate = await getExchangeRate();
  return Response.json({ rate }, { headers: {
    'cache-control': rate ? 'public, max-age=300' : 'no-store',
    'vercel-cdn-cache-control': rate ? 'public, s-maxage=600' : 'no-store',
  } });
}
