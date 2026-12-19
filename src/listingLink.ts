export const marketplaceUrl = 'https://www.sukufeni.com/';

export function listingLink(id: string) {
  return marketplaceUrl + '?listing=' + encodeURIComponent(id);
}
