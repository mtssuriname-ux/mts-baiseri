export const siteCopy = {
  'home-title': { text: 'Zoek je iets?', limit: 65 },
  'home-intro': { text: 'Vraag het op SukuFeni. Verkopers kunnen reageren.', limit: 220 },
  'home-categories': { text: 'Ontdek categorieën', limit: 65 },
  'home-popular': { text: 'Populair op SukuFeni', limit: 65 },
  'home-recent': { text: 'Nieuw binnen', limit: 65 },
  'home-deals-prefix': { text: 'Onder', limit: 24 },
  'home-district': { text: 'In jouw district', limit: 65 },
  'home-personal': { text: 'Voor jou', limit: 65 },
  'home-history': { text: 'Recent bekeken', limit: 65 },
  'search-title': { text: 'Zoeken', limit: 65 },
  'business-directory-title': { text: 'Bedrijven', limit: 65 },
  'store-cta-title': { text: 'Wil je ook zo’n webshop opzetten?', limit: 90 },
  'store-cta-caption': { text: 'Beperkt aantal plekken beschikbaar.', limit: 150 },
  'profile-listings-title': { text: 'Mijn advertenties', limit: 65 },
  'listing-product-details': { text: 'Productdetails', limit: 65 },
  'listing-service-details': { text: 'Over deze dienst', limit: 65 },
  'listing-extra-details': { text: 'Extra details', limit: 65 },
  'listing-note-title': { text: 'Notitie van de verkoper', limit: 65 },
} as const;

export const copyLocales = ['nl', 'en', 'srn'] as const;
export const copyStyles = ['default', 'bold', 'italic', 'bold-italic', 'serif', 'monospace'] as const;
export type CopyKey = keyof typeof siteCopy;
export type CopyLocale = typeof copyLocales[number];
export type CopyStyle = typeof copyStyles[number];
export type CopyOverride = {
  key: CopyKey;
  locale: CopyLocale;
  text: string;
  fontSize: number | null;
  style: CopyStyle;
  revision: string;
};
export function isCopyKey(value: unknown): value is CopyKey {
  return typeof value === 'string' && Object.hasOwn(siteCopy, value);
}
export function isCopyLocale(value: unknown): value is CopyLocale {
  return copyLocales.some(locale => locale === value);
}
export function isCopyStyle(value: unknown): value is CopyStyle {
  return copyStyles.some(style => style === value);
}
