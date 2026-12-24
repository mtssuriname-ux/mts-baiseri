import { marketplaceUrl } from './listingLink.js';
import { publicProfilePath } from './marketplace.js';

export function profilePublicUrl(username: string) {
  return new URL(publicProfilePath(username), marketplaceUrl).href;
}

export function profilePreviewImage(username: string, revision: number) {
  const url = new URL('/api/share', marketplaceUrl);
  url.searchParams.set('profile-image', username);
  url.searchParams.set('v', String(revision));
  return url.href;
}
