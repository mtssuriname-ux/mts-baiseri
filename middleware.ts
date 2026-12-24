import { next, rewrite } from '@vercel/functions';
import { publicHandleFromPath } from './src/marketplace.js';

export const config = { matcher: ['/', '/:slug', '/profiel/:username', '/kerstloting', '/promo/kerst/:path*'] };

export default function middleware(request: Request) {
  const url = new URL(request.url);
  if (process.env.VERCEL_ENV === 'production') {
    if (url.pathname.replace(/\/$/, '') === '/kerstloting') {
      return Response.redirect(new URL('/', url), 308);
    }
    if (url.pathname.startsWith('/promo/kerst/')) {
      return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
  }

  const profile = publicHandleFromPath(url.pathname);
  if (profile && (request.method === 'GET' || request.method === 'HEAD')) {
    const preview = new URL('/api/share', url);
    preview.searchParams.set('profile', profile);
    if (url.searchParams.get('uitnodiging') === '1') preview.searchParams.set('uitnodiging', '1');
    return rewrite(preview);
  }

  const id = url.searchParams.get('listing') ?? '';
  if (url.pathname !== '/' || (request.method !== 'GET' && request.method !== 'HEAD') ||
    !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return next();

  const preview = new URL('/api/share', url);
  preview.searchParams.set('listing', id);
  if (url.searchParams.get('uitnodiging') === '1') preview.searchParams.set('uitnodiging', '1');
  return rewrite(preview);
}
