export const currencies = ['SRD', 'USD'] as const;
export type Currency = typeof currencies[number];
export const isCurrency = (value: unknown): value is Currency => value === 'SRD' || value === 'USD';

export type ExchangeRate = { srdPerUsd: number; observedAt: string; source: 'CME' | 'Explore Suriname' };
export const rateMaxAge = 72 * 60 * 60 * 1000;

export function isCurrentRate(value: unknown, now = Date.now()): value is ExchangeRate {
  if (!value || typeof value !== 'object') return false;
  const rate = value as Partial<ExchangeRate>;
  const age = typeof rate.observedAt === 'string' ? now - Date.parse(rate.observedAt) : NaN;
  return typeof rate.srdPerUsd === 'number' && rate.srdPerUsd > 0 && rate.srdPerUsd < 1_000_000 &&
    (rate.source === 'CME' || rate.source === 'Explore Suriname') && age >= -300_000 && age <= rateMaxAge;
}

const number = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 });
export function formatMoney(amount: number, currency: Currency) {
  return currency + ' ' + (amount > 0 && amount < 0.005 ? '<0,01' : number.format(amount));
}

export function convertMoney(amount: number, from: Currency, to: Currency, rate: ExchangeRate) {
  if (from === to) return amount;
  return from === 'USD' ? amount * rate.srdPerUsd : amount / rate.srdPerUsd;
}
