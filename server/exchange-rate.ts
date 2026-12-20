import { isCurrentRate, type ExchangeRate } from '../src/currency.js';

const cmeUrl = 'https://cme.sr/Home/GetTodaysExchangeRates/';
const exploreUrl = 'https://exploresuriname.com/currency.html';
const refreshInterval = 15 * 60 * 1000;
let cached: ExchangeRate | null = null;
let nextAttempt = 0;
let pending: Promise<ExchangeRate | null> | undefined;

function observation(buyValue: unknown, sellValue: unknown, date: Date, source: ExchangeRate['source']): ExchangeRate {
  const number = (value: unknown) => typeof value === 'string' ? Number(value.trim().replace(',', '.')) :
    typeof value === 'number' ? value : NaN;
  const buy = number(buyValue);
  const sell = number(sellValue);
  if (!(buy > 0 && buy <= sell && sell < 1_000_000) || !Number.isFinite(date.getTime())) {
    throw new Error('Invalid USD exchange rate');
  }
  const rate = { srdPerUsd: (buy + sell) / 2, observedAt: date.toISOString(), source };
  if (!isCurrentRate(rate)) throw new Error('USD exchange rate is out of date');
  return rate;
}

async function fetchCme() {
  const response = await fetch(cmeUrl, {
    method: 'POST', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(3500),
  });
  if (!response.ok) throw new Error('CME unavailable');
  const body = await response.json();
  const stamp = typeof body.BusinessDate === 'string' ? body.BusinessDate.trim() : '';
  const time = typeof body.UpdatedTime === 'string' ? body.UpdatedTime.trim() : '';
  // The source's unzoned business dates are in Paramaribo (UTC−03:00).
  const localStamp = /[T ]\d{1,2}:\d{2}/.test(stamp) ? stamp : [stamp, time || '00:00'].join(' ');
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2}|GMT|UTC)$/i.test(localStamp);
  const date = new Date(hasZone ? localStamp : localStamp.replace('T', ' ') + ' GMT-0300');
  return observation(body.BuyUsdExchangeRate, body.SaleUsdExchangeRate, date, 'CME');
}

async function fetchExplore() {
  const response = await fetch(exploreUrl, { signal: AbortSignal.timeout(3500) });
  if (!response.ok) throw new Error('Explore Suriname unavailable');
  const html = await response.text();
  const heading = /<h[1-6]\b[^>]*>\s*CME\s+Cash\s+Rates\s*<\/h[1-6]>/i.exec(html);
  if (!heading) throw new Error('CME section missing');
  const remainder = html.slice(heading.index + heading[0].length).split(/<h[1-6]\b/i)[0];
  const table = /<table\b[\s\S]*?<\/table>/i.exec(remainder);
  if (!table) throw new Error('CME rate table missing');
  const text = (value: string) => value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
  const timestamp = /\b(\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\s+\d{1,2}:\d{2})\s+SR\b/i.exec(text(remainder.slice(0, table.index)))?.[1];
  if (!timestamp) throw new Error('CME rate date missing');
  const rows = [...table[0].matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map(row =>
    [...row[0].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(cell => text(cell[1])));
  const header = rows[0] ?? [];
  const usd = rows.find(row => row[0] === 'USD');
  return observation(usd?.[header.findIndex(cell => /we buy/i.test(cell))],
    usd?.[header.findIndex(cell => /we sell/i.test(cell))], new Date(timestamp + ' GMT-0300'), 'Explore Suriname');
}

export function getExchangeRate(): Promise<ExchangeRate | null> {
  if (pending) return pending;
  if (Date.now() < nextAttempt) return Promise.resolve(isCurrentRate(cached) ? cached : null);
  pending = fetchCme().catch(fetchExplore).then(rate => {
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
