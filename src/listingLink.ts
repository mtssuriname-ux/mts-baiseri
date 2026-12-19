export const marketplaceUrl = 'https://mts-baiseri.vercel.app/';

export function listingLink(id: string) {
  return marketplaceUrl + '?listing=' + encodeURIComponent(id);
}
