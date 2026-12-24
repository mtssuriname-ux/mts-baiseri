import { listingPrice, profileHandle, type ListingAmount } from '../src/marketplace.js';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { neon } from '@neondatabase/serverless';
import { get } from '@vercel/blob';
import sharp from 'sharp';
import { marketplaceUrl, listingLink, listingShareLink } from '../src/listingLink.js';
import { publicProfileShare } from '../server/business-profiles.js';
import { profileShareLink } from '../src/referrals.js';
import { profilePublicUrl, profilePreviewImage } from '../src/profileShare.js';

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const icon = '/icons/baiseri-512.png';
const imageWidth = 1200;
const imageHeight = 630;
const noStore = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

type PublicListing = ListingAmount & { title: string; description: string; district: string; photo_path: string };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);

async function privatePhoto(path: string) {
  const blob = await get(path, { access: 'private' });
  return blob?.statusCode === 200 ? new Response(blob.stream).arrayBuffer().then(Buffer.from) : null;
}

async function listingImage(path: string) {
  if (path.startsWith('service-no-photo/')) return null;
  const example = /^example-photos\/([a-z]+)\/[a-f0-9-]+\.webp$/.exec(path)?.[1];
  const photo = example
    ? await readFile(join(process.cwd(), 'public', 'test-photos', example + '.webp'))
    : await privatePhoto(path);
  if (!photo) return null;

  const logo = await sharp(join(process.cwd(), 'public', icon)).resize(104, 104).png().toBuffer();
  return new Uint8Array(await sharp(photo)
    .resize(imageWidth, imageHeight, { fit: 'contain', background: '#153c30' })
    .flatten({ background: '#153c30' })
    .composite([{ input: logo, gravity: 'southeast' }])
    .jpeg({ quality: 78 })
    .toBuffer());
}

const appShell = readFile(join(process.cwd(), 'dist', 'index.html'), 'utf8').catch(() => null);

async function listingPage(id: string, listing?: PublicListing, invited = false) {
  const title = listing ? listing.title + ' | SukuFeni' : 'Advertentie op SukuFeni';
  const details = listing?.description.replace(/\s+/g, ' ').trim() ?? '';
  const excerpt = [...details].length > 130 ? [...details].slice(0, 129).join('').trimEnd() + '…' : details;
  const description = listing
    ? [listingPrice(listing), listing.district, excerpt].filter(Boolean).join(' · ')
    : 'Bekijk de advertentie op SukuFeni, de online marktplaats voor Suriname.';
  const imageUrl = new URL(icon, marketplaceUrl);
  const hasPhoto = !!listing && !listing.photo_path.startsWith('service-no-photo/');
  if (listing && hasPhoto) {
    imageUrl.pathname = '/api/share';
    imageUrl.searchParams.set('image', id);
    imageUrl.searchParams.set('v', createHash('sha256').update(listing.photo_path).digest('hex').slice(0, 12));
  }
  const head = socialHead(title, description, invited ? listingShareLink(id) : listingLink(id), imageUrl.href,
    listing?.title ?? 'SukuFeni-logo', hasPhoto);
  const shell = await appShell;
  const target = '/index.html?listing=' + encodeURIComponent(id) + (invited ? '&uitnodiging=1' : '');
  const html = shell
    ? shell.replace(/<!-- social-preview:start -->[\s\S]*?<!-- social-preview:end -->/, () => head)
    : `<!doctype html><html lang="nl"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="${icon}">${head}</head><body>
<a href="${target}">Open advertentie op SukuFeni</a>
<script>location.replace(${JSON.stringify(target)})</script></body></html>`;
  return new Response(html, { headers: { ...noStore, 'content-type': 'text/html; charset=utf-8' } });
}

function socialHead(title: string, description: string, url: string, image: string, alt: string, wide: boolean) {
  const metadata = [
    ['og:type', 'website'],
    ['og:site_name', 'SukuFeni'],
    ['og:url', url],
    ['og:title', title],
    ['og:description', description],
    ['og:image', image],
    ['og:image:type', wide ? 'image/jpeg' : 'image/png'],
    ['og:image:width', String(wide ? imageWidth : 512)],
    ['og:image:height', String(wide ? imageHeight : 512)],
    ['og:image:alt', alt],
  ].map(([property, value]) => `<meta property="${property}" content="${escapeHtml(value)}">`).join('\n');
  return `<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta name="twitter:card" content="${wide ? 'summary_large_image' : 'summary'}">
${metadata}`;
}

type SharedProfile = NonNullable<Awaited<ReturnType<typeof publicProfileShare>>>;

async function profileImage(profile: SharedProfile) {
  const [cover, avatar] = await Promise.all([
    profile.cover_path ? privatePhoto(profile.cover_path).catch(() => null) : null,
    profile.avatar_path ? privatePhoto(profile.avatar_path).catch(() => null) : null,
  ]);
  if (!cover && !avatar) return null;
  const background = '#165d42';
  const canvas = cover
    ? sharp(cover).resize(imageWidth, imageHeight, { fit: 'cover' }).flatten({ background })
    : sharp({ create: { width: imageWidth, height: imageHeight, channels: 3, background } });
  if (avatar) {
    const size = cover ? 196 : 370;
    const logo = await sharp(avatar).resize(size, size, { fit: 'contain', background: '#fff' })
      .flatten({ background: '#fff' }).extend({ top: 7, bottom: 7, left: 7, right: 7, background: '#fff' }).png().toBuffer();
    canvas.composite([{ input: logo, ...(cover ? { left: 32, top: imageHeight - size - 46 } : { gravity: 'centre' }) }]);
  }
  return new Uint8Array(await canvas.jpeg({ quality: 81 }).toBuffer());
}

async function profilePage(username: string, profile: SharedProfile | undefined, invited: boolean, status = profile ? 200 : 404) {
  const name = profile?.name ?? 'Openbaar profiel';
  const description = profile?.bio.replace(/\s+/g, ' ').trim() || 'Bekijk het aanbod en de openbare contactgegevens op SukuFeni.';
  const wide = !!(profile?.avatar_path || profile?.cover_path);
  const head = socialHead(name + ' | SukuFeni', description,
    invited ? profileShareLink(username) : profilePublicUrl(username),
    wide && profile ? profilePreviewImage(username, profile.revision) : new URL(icon, marketplaceUrl).href,
    wide ? 'Logo en omslag van ' + name : 'SukuFeni-logo', wide);
  const shell = await appShell;
  const html = shell
    ? shell.replace(/<!-- social-preview:start -->[\s\S]*?<!-- social-preview:end -->/, () => head)
    : `<!doctype html><html lang="nl"><head><meta charset="utf-8">${head}</head><body><h1>${escapeHtml(name)}</h1><p>${escapeHtml(description)}</p></body></html>`;
  return new Response(html, { status, headers: { ...noStore, 'content-type': 'text/html; charset=utf-8' } });
}

async function shareProfile(params: URLSearchParams) {
  const image = params.get('profile-image');
  const username = image ?? params.get('profile') ?? '';
  if (!profileHandle.test(username)) return new Response(null, { status: 404, headers: noStore });
  const invited = params.get('uitnodiging') === '1';
  try {
    const profile = await publicProfileShare(neon(process.env.DATABASE_URL!), username);
    if (image === null) return await profilePage(username, profile, invited);
    if (!profile) return new Response(null, { status: 404, headers: noStore });
    const bytes = await profileImage(profile);
    if (bytes) return new Response(bytes, { headers: { ...noStore, 'content-type': 'image/jpeg' } });
  } catch (error) {
    console.error('SukuFeni profile preview failed', error instanceof Error ? error.name : 'UnknownError');
    if (image === null) return profilePage(username, undefined, invited, 503);
  }
  return new Response(null, { status: 302, headers: { ...noStore, location: icon } });
}

export default {
  async fetch(request: Request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
    }
    const params = new URL(request.url).searchParams;
    if (params.has('profile') || params.has('profile-image')) return await shareProfile(params);
    const image = params.get('image');
    const invited = params.get('uitnodiging') === '1';
    const id = image ?? params.get('listing') ?? '';
    if (!uuid.test(id)) return new Response(null, { status: 404, headers: noStore });

    try {
      const sql = neon(process.env.DATABASE_URL!);
      const [listing] = await sql`
        SELECT title, description, price, currency, price_mode, district, photo_path FROM public.listings
        WHERE id = ${id} AND status = 'active'
      ` as PublicListing[];
      if (image === null) return await listingPage(id, listing, invited);
      if (!listing) return new Response(null, { status: 404, headers: noStore });
      const bytes = await listingImage(listing.photo_path);
      if (bytes) return new Response(bytes, { headers: { ...noStore, 'content-type': 'image/jpeg' } });
    } catch (error) {
      console.error('SukuFeni share preview failed', error instanceof Error ? error.name : 'UnknownError');
      if (image === null) return listingPage(id, undefined, invited);
    }
    return new Response(null, { status: 302, headers: { ...noStore, location: icon } });
  },
};
