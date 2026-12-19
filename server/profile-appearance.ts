import { randomUUID } from 'node:crypto';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { get, put } from '@vercel/blob';
import { waitUntil } from '@vercel/functions';
import sharp from 'sharp';
import { currentUser } from './auth.js';
import { cleanPhotos } from './accounts.js';
import { profileHandle, profileImageDimensions, type ProfileImageKind } from '../src/marketplace.js';

type Sql = NeonQueryFunction<false, false>;
type AppearanceRow = { avatar_path?: string | null; cover_path?: string | null; bio?: string; revision?: number };
const maxBytes = 900_000;
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store' } });
const appearance = (row?: AppearanceRow) => ({
  bio: row?.bio ?? '', avatar: !!row?.avatar_path, cover: !!row?.cover_path, revision: row?.revision ?? 0,
});

export async function profilePhoto(request: Request, url: URL, sql: Sql) {
  if (request.method !== 'GET') return json({ message: 'Ongeldige aanvraag.' }, 405);
  const kind = url.searchParams.get('kind');
  const username = url.searchParams.get('username') ?? '';
  if ((kind !== 'avatar' && kind !== 'cover') || !profileHandle.test(username))
    return json({ message: 'Afbeelding niet gevonden.' }, 404);
  const [row] = await sql`
    SELECT CASE WHEN ${kind} = 'avatar' THEN a.avatar_path ELSE a.cover_path END AS path
    FROM public.market_public_names n
    JOIN neon_auth."user" u ON u.id::text=n.owner_id
    JOIN public.market_profile_appearance a ON a.user_id=u.id
    WHERE n.username=${username} AND NOT coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires">now()),false)
  `;
  if (!row?.path) return json({ message: 'Afbeelding niet gevonden.' }, 404);
  const blob = await get(row.path, { access: 'private' });
  if (!blob || blob.statusCode !== 200) return json({ message: 'Afbeelding niet gevonden.' }, 404);
  return new Response(blob.stream, { headers: {
    'content-type': 'image/webp', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
  } });
}

export async function profileAppearance(request: Request, sql: Sql) {
  if (request.method !== 'GET' && request.method !== 'POST') return json({ message: 'Ongeldige aanvraag.' }, 405);
  const user = await currentUser(request);
  if (!user) return json({ message: 'Log in om je profiel te bewerken.' }, 401);
  const [current] = await sql`
    SELECT bio, avatar_path, cover_path, revision FROM public.market_profile_appearance WHERE user_id=${user.id}::uuid
  ` as AppearanceRow[];
  if (request.method === 'GET') return json(appearance(current));
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data'))
    return json({ message: 'Ongeldig formulier.' }, 415);
  const form = await request.formData();
  const bio = form.get('bio');
  const revision = form.get('revision');
  if (typeof bio !== 'string' || bio.trim().length > 160 || typeof revision !== 'string' || !/^\d{1,9}$/.test(revision))
    return json({ message: 'Gebruik maximaal 160 tekens voor je bio.' }, 400);
  const stale = () => json({ message: 'Je profiel is intussen aangepast. Open het opnieuw voordat je opslaat.' }, 409);
  if (Number(revision) !== (current?.revision ?? 0)) return stale();

  const decoded = new Map<ProfileImageKind, Buffer>();
  for (const kind of ['avatar', 'cover'] as const) {
    const file = form.get(kind);
    if (file === null) continue;
    if (!(file instanceof File) || file.size === 0 || file.size > maxBytes)
      return json({ message: 'Kies een afbeelding van maximaal 900 kB.' }, 400);
    try {
      const pipeline = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 16_000_000 });
      const { format } = await pipeline.metadata();
      if (!format || !['jpeg', 'png', 'webp'].includes(format)) throw new Error('Unsupported image');
      const [width, height] = profileImageDimensions[kind];
      decoded.set(kind, await pipeline.rotate().resize(width, height, { fit: 'cover' }).webp({ quality: 83 }).toBuffer());
    } catch {
      return json({ message: 'Kies een geldige JPG-, PNG- of WebP-afbeelding.' }, 400);
    }
  }

  const uploaded: string[] = [];
  const paths = {
    avatar: form.get('remove_avatar') === '1' ? null : current?.avatar_path ?? null,
    cover: form.get('remove_cover') === '1' ? null : current?.cover_path ?? null,
  };
  async function queueUnused() {
    if (!uploaded.length) return;
    await sql`INSERT INTO public.photo_cleanup(path)
      SELECT v.path FROM unnest(${uploaded}::text[]) v(path)
      WHERE NOT EXISTS(SELECT FROM public.market_profile_appearance a WHERE v.path IN (a.cover_path,a.avatar_path))
      ON CONFLICT DO NOTHING`;
  }
  try {
    for (const [kind, bytes] of decoded) {
      const path = `profiles/${randomUUID()}.webp`;
      uploaded.push(path);
      paths[kind] = (await put(path, bytes, { access: 'private', addRandomSuffix: false, contentType: 'image/webp' })).pathname;
    }
    const values = { bio: bio.trim(), avatar: paths.avatar, cover: paths.cover };
    const [saved] = current ? await sql`
      UPDATE public.market_profile_appearance SET bio=${values.bio}, avatar_path=${values.avatar},
        cover_path=${values.cover}, revision=revision+1
      WHERE user_id=${user.id}::uuid AND revision=${Number(revision)}
      RETURNING bio, avatar_path, cover_path, revision
    ` : await sql`
      INSERT INTO public.market_profile_appearance(user_id,bio,avatar_path,cover_path)
      VALUES (${user.id}::uuid,${values.bio},${values.avatar},${values.cover}) ON CONFLICT DO NOTHING
      RETURNING bio, avatar_path, cover_path, revision
    `;
    if (!saved) {
      await queueUnused();
      return stale();
    }
    waitUntil(cleanPhotos(sql).catch(() => console.error('Profile image cleanup queued for retry')));
    return json(appearance(saved));
  } catch (error) {
    await queueUnused().catch(() => console.error('Profile image cleanup could not be queued'));
    throw error;
  }
}
