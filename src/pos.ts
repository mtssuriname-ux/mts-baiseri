import type { Currency } from './currency.js';

export const posPayments = { cash: 'Contant', transfer: 'Overboeking', card: 'Kaart', other: 'Anders' } as const;
export type PosPayment = keyof typeof posPayments;
export type PosPaymentPart = { payment: PosPayment; amount_cents: number };
export type PosKind = 'product' | 'service';
export type PosItem = {
  id: string; name: string; price_cents: number; currency: Currency; stock: number; active: boolean; revision: number;
  kind: PosKind; source_listing_id: string | null; has_photo: boolean; has_source_photo: boolean;
  listing_status?: string | null; shared?: boolean; online_ordering?: boolean; reserved?: number; batch_size?: number | null;
};
export type PosPublishItem = Pick<PosItem, 'id' | 'name' | 'price_cents' | 'currency' | 'revision'>;
export type PosCatalogListing = {
  id: string; name: string; kind: PosKind; price_cents: number | null; currency: Currency; has_photo: boolean;
  item: PosItem | null; listing_status?: string;
};
export type PosLine = Pick<PosItem, 'id' | 'name' | 'price_cents'> & { quantity: number };
export type PosSale = {
  id: string; created_at: string; voided_at: string | null; payment: PosPayment; currency: Currency;
  total_cents: string; lines: PosLine[]; payments?: PosPaymentPart[] | null;
};
export type PosSales = { sales: PosSale[]; more: boolean; totals: { payment: PosPayment; currency: Currency; total_cents: string; count: number }[] };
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
