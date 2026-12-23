export const marketplaceUrl = 'https://www.sukufeni.com/';

export function listingLink(id: string) {
  return marketplaceUrl + '?listing=' + encodeURIComponent(id);
}

export function listingShareLink(id: string) {
  return listingLink(id) + '&uitnodiging=1';
}
