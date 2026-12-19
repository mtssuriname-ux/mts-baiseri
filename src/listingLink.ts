export const baiSeriUrl = 'https://mts-baiseri.vercel.app/';

export function listingLink(id: string) {
  return baiSeriUrl + '?listing=' + encodeURIComponent(id);
}
