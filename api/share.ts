import { listingPrice, type ListingAmount } from '../src/marketplace.js';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { neon } from '@neondatabase/serverless';
import { get } from '@vercel/blob';
import sharp from 'sharp';
import { marketplaceUrl, listingLink, listingShareLink } from '../src/listingLink.js';

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const icon = '/icons/baiseri-512.png';
const imageWidth = 1200;
const imageHeight = 630;
const noStore = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

type PublicListing = ListingAmount & { title: string; description: string; district: string; photo_path: string };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);

async function listingImage(path: string) {
  if (path.startsWith('service-no-photo/')) return null;
  const example = /^example-photos\/([a-z]+)\/[a-f0-9-]+\.webp$/.exec(path)?.[1];
  const photo = example
    ? await readFile(join(process.cwd(), 'public', 'test-photos', example + '.webp'))
    : await get(path, { access: 'private' }).then(blob =>
      blob?.statusCode === 200 ? new Response(blob.stream).arrayBuffer().then(Buffer.from) : null);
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
  const metadata = [
    ['og:type', 'website'],
    ['og:site_name', 'SukuFeni'],
    ['og:url', invited ? listingShareLink(id) : listingLink(id)],
    ['og:title', title],
    ['og:description', description],
    ['og:image', imageUrl.href],
    ['og:image:type', hasPhoto ? 'image/jpeg' : 'image/png'],
    ['og:image:width', String(hasPhoto ? imageWidth : 512)],
    ['og:image:height', String(hasPhoto ? imageHeight : 512)],
    ['og:image:alt', listing ? listing.title : 'SukuFeni-logo'],
  ].map(([property, value]) => `<meta property="${property}" content="${escapeHtml(value)}">`).join('\n');
  const head = `<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta name="twitter:card" content="summary_large_image">
${metadata}`;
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

export default {
  async fetch(request: Request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
    }
    const params = new URL(request.url).searchParams;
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
