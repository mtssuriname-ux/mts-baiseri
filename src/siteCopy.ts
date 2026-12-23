export const siteCopy = {
  'header-profile': { text: 'Profiel', limit: 28 },
  'header-sign-in': { text: 'Inloggen', limit: 28 },
  'nav-home': { text: 'Home', limit: 22 },
  'nav-search': { text: 'Zoeken', limit: 22 },
  'nav-messages': { text: 'Berichten', limit: 22 },
  'home-buy-title': { text: 'Ik zoek iets', limit: 65 },
  'home-buy-caption': { text: 'Vind wat je nodig hebt', limit: 100 },
  'home-sell-title': { text: 'Ik wil verkopen', limit: 65 },
  'home-sell-caption': { text: 'Maak van je spullen geld', limit: 100 },
  'home-opportunities': { text: 'Verdien met Verkoopkansen', limit: 80 },
  'intro-open': { text: 'Bekijk introductie', limit: 45 },
  'intro-caption': { text: 'Zo werkt SukuFeni', limit: 70 },
  'intro-later': { text: 'Later', limit: 25 },
  'stats-users': { text: 'Geregistreerde gebruikers', limit: 50 },
  'traffic-website': { text: 'Website', limit: 32 },
  'traffic-shop': { text: 'Winkel', limit: 32 },
  'traffic-public-profile': { text: 'Openbaar profiel', limit: 42 },
  'traffic-views': { text: 'keer bekeken', limit: 40 },
  'traffic-visitor': { text: 'bezoeker', limit: 32 },
  'traffic-visitors': { text: 'bezoekers', limit: 40 },
  'traffic-estimated': { text: 'geschat', limit: 28 },
  'stats-listings': { text: 'Beschikbare advertenties', limit: 50 },
  'home-category-electronics': { text: 'Elektronica', limit: 40 },
  'home-category-cars': { text: 'Auto’s', limit: 40 },
  'home-category-living': { text: 'Wonen', limit: 40 },
  'home-category-clothing': { text: 'Kleding', limit: 40 },
  'search-placeholder': { text: 'Wat zoek je vandaag?', limit: 100, textOnly: true },
  'search-filters': { text: 'Meer filters', limit: 45, textOnly: true },
  'catalog-products': { text: 'Producten', limit: 30 },
  'catalog-services': { text: 'Diensten', limit: 30 },
  'catalog-businesses': { text: 'Bedrijven', limit: 30 },
  'messages-title': { text: 'Berichten', limit: 65 },
  'profile-more': { text: 'Meer', limit: 25 },
  'store-share': { text: 'Delen', limit: 28 },
  'store-message': { text: 'Stuur bericht', limit: 42 },
  'store-register': { text: 'Registreer gratis', limit: 55 },
  'listing-contact': { text: 'Stuur bericht', limit: 42 },
  'listing-offer': { text: 'Doe een bod', limit: 42 },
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
