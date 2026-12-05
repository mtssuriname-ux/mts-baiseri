import { neon } from '@neondatabase/serverless';
import { del, get, put } from '@vercel/blob';
import sharp from 'sharp';
import { auth, currentUser } from '../server/auth.js';
import { categories, conditions, districts, payments } from '../src/catalog.js';

const maxPhotoBytes = 2_500_000;
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const fail = (message: string, status: number) => json({ message }, status);
const database = () => neon(process.env.DATABASE_URL!);

async function saveListing(request: Request, editing: boolean) {
  const user = await currentUser(request);
  if (!user) return fail('Log in om je advertentie op te slaan.', 401);
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) return fail('Ongeldig formulier.', 415);
  const form = await request.formData();
  const value = (key: string) => String(form.get(key) ?? '').trim();
  const id = value('id');
  const title = value('title');
  const category = value('category');
  const subcategory = value('subcategory');
  const price = value('price').replace(',', '.');
  const condition = value('condition');
  const district = value('district');
  const payment = value('payment');
  if (!uuid.test(id) || title.length < 2 || title.length > 100 || !Object.hasOwn(categories, category) ||
    (categories[category].length ? !categories[category].includes(subcategory) : subcategory !== '') ||
    !/^\d{1,9}(\.\d{1,2})?$/.test(price) || Number(price) <= 0 ||
    !conditions.includes(condition) || !districts.includes(district) || !payments.includes(payment)) {
    return fail('Controleer de naam, categorie, prijs en overige gegevens.', 400);
  }
  const sql = database();
  if (editing) {
    const [updated] = await sql`
      UPDATE public.listings SET title = ${title}, category = ${category}, subcategory = ${subcategory},
        price = ${price}, negotiable = ${value('negotiable') === 'on'}, condition = ${condition},
        district = ${district}, payment = ${payment}
      WHERE id = ${id} AND owner_id = ${user.id} AND status <> 'removed'
      RETURNING id
    `;
    return updated ? json(updated) : fail('Advertentie niet gevonden.', 404);
  }
  const [existing] = await sql`SELECT id, owner_id FROM public.listings WHERE id = ${id}`;
  if (existing) return existing.owner_id === user.id ? json({ id }) : fail('Advertentie niet gevonden.', 404);
  const photo = form.get('photo');
  if (!(photo instanceof File) || !photo.size || photo.size > maxPhotoBytes ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) {
    return fail('Kies een JPG-, PNG- of WebP-foto van maximaal 2,5 MB.', 400);
  }
  let image: Buffer;
  try {
    const pipeline = sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 16_000_000 });
    const { format } = await pipeline.metadata();
    if (!format || !['jpeg', 'png', 'webp'].includes(format)) throw new Error('Invalid image');
    image = await pipeline.rotate().resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    return fail('Deze foto kan niet worden geopend. Kies een andere foto.', 400);
  }

  const blob = await put(`listings/${id}.webp`, image, { access: 'private', addRandomSuffix: true, contentType: 'image/webp' });
  try {
    const inserted = await sql`
      INSERT INTO public.listings (id, owner_id, title, category, subcategory, price, negotiable, condition, district, payment, photo_path)
      VALUES (${id}, ${user.id}, ${title}, ${category}, ${subcategory}, ${price}, ${value('negotiable') === 'on'}, ${condition}, ${district}, ${payment}, ${blob.pathname})
      ON CONFLICT (id) DO NOTHING RETURNING id
    `;
    if (inserted.length) return json({ id }, 201);
    await del(blob.pathname).catch(() => console.error('Duplicate photo cleanup failed'));
    const [winner] = await sql`SELECT owner_id FROM public.listings WHERE id = ${id}`;
    return winner?.owner_id === user.id ? json({ id }) : fail('Advertentie niet gevonden.', 404);
  } catch (error) {
    // A failed response can follow a committed insert. Check the file reference before cleanup.
    const [saved] = await sql`SELECT photo_path FROM public.listings WHERE id = ${id}`;
    if (saved?.photo_path === blob.pathname) return json({ id });
    await del(blob.pathname).catch(() => console.error('Photo cleanup failed'));
    throw error;
  }
}

async function changeStatus(request: Request) {
  const user = await currentUser(request);
  if (!user) return fail('Log in om je advertentie te beheren.', 401);
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== 'string' || !uuid.test(body.id) ||
    !['active', 'paused', 'sold', 'removed'].includes(body.status)) {
    return fail('Ongeldige advertentie of status.', 400);
  }
  const sql = database();
  const [updated] = await sql`
    UPDATE public.listings SET status = ${body.status}
    WHERE id = ${body.id} AND owner_id = ${user.id}
      AND (status <> 'removed' OR ${body.status} = 'removed')
    RETURNING id, status
  `;
  return updated ? json(updated) : fail('Advertentie niet gevonden.', 404);
}

export default {
  async fetch(request: Request) {
    try {
      const url = new URL(request.url);
      if (request.method === 'POST' && request.headers.get('origin') !== url.origin) return fail('Ongeldige aanvraag.', 403);
      const action = url.searchParams.get('action');
      if (action && ['session', 'register', 'login', 'logout'].includes(action)) return await auth(request, action);
      if (request.method === 'POST' && (action === 'publish' || action === 'edit')) {
        return await saveListing(request, action === 'edit');
      }
      if (request.method === 'POST' && action === 'status') return await changeStatus(request);
      if (request.method !== 'GET') return fail('Ongeldige aanvraag.', 405);
      const sql = database();
      if (action === 'photo') {
        const id = url.searchParams.get('id') ?? '';
        if (!uuid.test(id)) return fail('Foto niet gevonden.', 404);
        const [row] = await sql`SELECT photo_path FROM public.listings WHERE id = ${id} AND status = 'active'`;
        const user = row ? null : await currentUser(request);
        const [privatePhoto] = user ? await sql`
          SELECT photo_path FROM public.listings WHERE id = ${id} AND owner_id = ${user.id} AND status <> 'removed'
        ` : [];
        const photo = row ?? privatePhoto;
        if (!photo) return fail('Foto niet gevonden.', 404);
        const blob = await get(photo.photo_path, { access: 'private' });
        if (!blob || blob.statusCode !== 200) return fail('Foto niet gevonden.', 404);
        return new Response(blob.stream, { headers: { 'content-type': 'image/webp', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
      }
      if (action === 'mine') {
        const user = await currentUser(request);
        if (!user) return fail('Log in om je advertenties te bekijken.', 401);
        return json(await sql`
          SELECT id, title, category, subcategory, price, negotiable, condition, district, payment, status
          FROM public.listings WHERE owner_id = ${user.id} AND status <> 'removed' ORDER BY created_at DESC LIMIT 50
        `);
      }
      if (action !== 'browse') return fail('Pagina niet gevonden.', 404);
      const search = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
      const district = url.searchParams.get('district') ?? '';
      if (district && !districts.includes(district)) return fail('Kies een geldig district.', 400);
      return json(await sql`
        SELECT id, title, category, subcategory, price, negotiable, condition, district, payment, status
        FROM public.listings
        WHERE status = 'active' AND (${district} = '' OR district = ${district})
          AND (${search} = '' OR strpos(lower(concat_ws(' ', title, category, subcategory)), lower(${search})) > 0)
        ORDER BY created_at DESC LIMIT 50
      `);
    } catch (error) {
      console.error('Marketplace request failed', error instanceof Error ? error.name : 'UnknownError');
      return fail('Er ging iets mis. Probeer het zo opnieuw.', 500);
    }
  },
};
