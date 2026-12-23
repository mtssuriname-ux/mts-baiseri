export const siteLayout = {
  'home-actions': 'Startpagina · hoofdknoppen',
  'home-categories': 'Startpagina · categorieën',
  'home-sections': 'Startpagina · rubrieken',
  'profile-actions': 'Profiel · Advertentie maken en Mijn winkel',
  'profile-sections': 'Profiel · ruimte tussen acties en beheer',
  'profile-menu': 'Profiel · beheermenu',
  'profile-cover': 'Profiel en winkel · knoppen boven de foto',
  'store-contact': 'Winkel · contactknoppen',
  'store-tabs': 'Winkel · tabbladen',
  'store-cards': 'Winkel · advertenties',
  'search-tabs': 'Zoeken · tabbladen',
  'search-results': 'Zoeken · resultatenlijst',
  'listing-actions': 'Advertentie · contactknoppen',
  'messages-tabs': 'Berichten · tabbladen',
  'account-fields': 'Account · formuliervelden',
  'sell-fields': 'Advertentie plaatsen · formuliervelden',
} as const;

export type LayoutKey = keyof typeof siteLayout;
export type Spacing = { narrow: number | null; wide: number | null };
export type LayoutOverride = { key: LayoutKey; spacing: Spacing; revision: string };
export const maxSpacing = 32;
export const wideLayoutQuery = '(min-width: 700px)';

export function isLayoutKey(value: unknown): value is LayoutKey {
  return typeof value === 'string' && Object.hasOwn(siteLayout, value);
}

export function isSpacing(value: unknown): value is Spacing {
  if (!value || typeof value !== 'object') return false;
  const { narrow, wide } = value as Partial<Spacing>;
  const valid = (size: number | null | undefined) =>
    size === null || typeof size === 'number' && Number.isInteger(size) && size >= 0 && size <= maxSpacing;
  return valid(narrow) && valid(wide) && (narrow !== null || wide !== null);
}
