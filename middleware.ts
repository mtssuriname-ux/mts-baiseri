import { next, rewrite } from '@vercel/functions';

export const config = { matcher: ['/', '/promo/kerst/:path*'] };

export default function middleware(request: Request) {
  const url = new URL(request.url);
  if (url.pathname.startsWith('/promo/kerst/') && process.env.VERCEL_ENV === 'production' &&
    process.env.SUKUFENI_RAFFLE_ENABLED !== '1') {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  const id = url.searchParams.get('listing') ?? '';
  if (url.pathname !== '/' || (request.method !== 'GET' && request.method !== 'HEAD') ||
    !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return next();

  const preview = new URL('/api/share', url);
  preview.searchParams.set('listing', id);
  return rewrite(preview);
}
