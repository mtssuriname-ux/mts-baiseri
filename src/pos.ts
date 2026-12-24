import type { Currency } from './currency.js';

export const posPayments = { cash: 'Contant', transfer: 'Overboeking', card: 'Kaart', other: 'Anders' } as const;
export type PosPayment = keyof typeof posPayments;
export type PosItem = { id: string; name: string; price_cents: number; currency: Currency; stock: number; active: boolean; revision: number };
export type PosLine = Pick<PosItem, 'id' | 'name' | 'price_cents'> & { quantity: number };
export type PosSale = {
  id: string; created_at: string; voided_at: string | null; payment: PosPayment; currency: Currency;
  total_cents: string; lines: PosLine[];
};
export type PosDay = { sales: PosSale[]; more: boolean; totals: { payment: PosPayment; currency: Currency; total_cents: string; count: number }[] };
export const posPageSize = 20;
export const posMaxLines = 30;

export function isPosPayment(value: unknown): value is PosPayment {
  return typeof value === 'string' && Object.hasOwn(posPayments, value);
}

export function surinameDay() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Paramaribo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts();
  return ['year', 'month', 'day'].map(key => parts.find(part => part.type === key)?.value).join('-');
}
