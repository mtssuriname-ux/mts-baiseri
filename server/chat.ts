import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);
const json = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { 'cache-control': 'no-store' },
});
const missing = () => json({ message: 'Gesprek of advertentie niet beschikbaar.' }, 404);

export async function chat(request: Request, url: URL, sql: NeonQueryFunction<false, false>) {
  const user = await currentUser(request);
  if (!user) return json({ message: 'Log in om je berichten te bekijken.' }, 401);
  const id = url.searchParams.get('id');

  const listingId = url.searchParams.get('listingId');

  if (request.method === 'GET' && id === null && listingId === null) {
    return json(await sql`
      SELECT c.id, l.title, latest.created_at,
        EXISTS (
          SELECT 1 FROM public.listing_messages m
          WHERE m.conversation_id = c.id AND m.sender_id <> ${user.id} AND m.read_at IS NULL
        ) AS unread,
        EXISTS (
          SELECT 1 FROM public.listing_messages m
          WHERE m.conversation_id = c.id AND m.sender_id <> ${user.id}
            AND m.read_at IS NULL AND m.offer_action IS NOT NULL
        ) AS unread_offer
      FROM public.listing_conversations c
      JOIN public.listings l ON l.id = c.listing_id
      JOIN LATERAL (
        SELECT created_at FROM public.listing_messages
        WHERE conversation_id = c.id ORDER BY created_at DESC, id DESC LIMIT 1
      ) latest ON true
      WHERE ${user.id} IN (c.buyer_id, c.seller_id)
      ORDER BY latest.created_at DESC, c.id DESC LIMIT 100
    `);
  }

  if (request.method === 'GET') {
    if (!isId(id) && !isId(listingId)) return missing();
    const [thread] = await sql`
      SELECT c.id, l.title, l.status, c.buyer_id = ${user.id} AS buyer,
        public.market_chat_blocked(c.buyer_id, c.seller_id) AS blocked,
        EXISTS (SELECT 1 FROM public.market_blocks b WHERE b.blocker_id = ${user.id}
          AND b.blocked_id = CASE WHEN c.buyer_id = ${user.id} THEN c.seller_id ELSE c.buyer_id END) AS blocked_by_me,
        c.buyer_id = ${user.id} AND l.status = 'sold' AND NOT l.is_example
          AND EXISTS (SELECT 1 FROM public.listing_messages m
            WHERE m.conversation_id = c.id AND m.offer_status = 'accepted') AS can_rate,
        (SELECT r.stars FROM public.seller_ratings r WHERE r.conversation_id = c.id AND r.listing_id = l.id) AS rating,
        EXISTS (
          SELECT 1 FROM public.listing_conversations other
          JOIN public.listing_messages agreement ON agreement.conversation_id = other.id
          WHERE other.listing_id = l.id AND agreement.offer_status = 'accepted'
        ) AS agreed, COALESCE((
        SELECT json_agg(m ORDER BY m.created_at, m.id) FROM (
          SELECT id, body, created_at, read_at, sender_id = ${user.id} AS mine,
            offer_amount::text, offer_status, offer_action
          FROM public.listing_messages WHERE conversation_id = c.id
          ORDER BY (offer_status IS NOT DISTINCT FROM 'pending') DESC, created_at DESC, id DESC LIMIT 100
        ) m
      ), '[]'::json) AS messages
      FROM public.listing_conversations c JOIN public.listings l ON l.id = c.listing_id
      WHERE (c.id = ${id} OR (c.listing_id = ${listingId} AND c.buyer_id = ${user.id}))
        AND ${user.id} IN (c.buyer_id, c.seller_id)
    `;
    if (thread) return json(thread);
    if (!isId(listingId)) return missing();
    const [listing] = await sql`
      SELECT l.title, l.status, public.market_chat_blocked(l.owner_id, ${user.id}) AS blocked, EXISTS (
        SELECT 1 FROM public.listing_conversations c JOIN public.listing_messages m ON m.conversation_id = c.id
        WHERE c.listing_id = l.id AND m.offer_status = 'accepted'
      ) AS agreed FROM public.listings l
      WHERE l.id = ${listingId} AND owner_id <> ${user.id} AND status = 'active' AND NOT is_example
    `;
    return listing ? json({ ...listing, id: null, buyer: true, messages: [] }) : missing();
  }

  if (request.method !== 'POST') return json({ message: 'Ongeldige aanvraag.' }, 405);
  const input = await request.json().catch(() => null);
  if (input?.action === 'block') {
    if (!isId(id) || typeof input.blocked !== 'boolean') return missing();
    const [other] = await sql`
      SELECT CASE WHEN buyer_id = ${user.id} THEN seller_id ELSE buyer_id END AS id
      FROM public.listing_conversations
      WHERE id = ${id} AND ${user.id} IN (buyer_id, seller_id)
    `;
    if (!other) return missing();
    if (input.blocked) {
      await sql`INSERT INTO public.market_blocks VALUES (${user.id}, ${other.id}) ON CONFLICT DO NOTHING`;
    } else {
      await sql`DELETE FROM public.market_blocks WHERE blocker_id = ${user.id} AND blocked_id = ${other.id}`;
    }
    return json({ ok: true });
  }

  if (input?.action === 'rate') {
    if (!isId(id) || !Number.isInteger(input.stars) || input.stars < 1 || input.stars > 5) {
      return json({ message: 'Kies een beoordeling van 1 tot 5 sterren.' }, 400);
    }
    const [rating] = await sql`
      WITH eligible AS (
        SELECT l.id, c.id AS conversation_id, c.seller_id
        FROM public.listing_conversations c JOIN public.listings l ON l.id = c.listing_id
        WHERE c.id = ${id} AND c.buyer_id = ${user.id} AND c.seller_id = l.owner_id
          AND l.status = 'sold' AND NOT l.is_example
          AND EXISTS (SELECT 1 FROM public.listing_messages m
            WHERE m.conversation_id = c.id AND m.offer_status = 'accepted')
        FOR NO KEY UPDATE OF l
      )
      INSERT INTO public.seller_ratings (listing_id, conversation_id, seller_id, stars)
      SELECT id, conversation_id, seller_id, ${input.stars} FROM eligible
      ON CONFLICT (listing_id) DO UPDATE SET stars = EXCLUDED.stars
      WHERE seller_ratings.conversation_id = EXCLUDED.conversation_id
      RETURNING stars
    `;
    return rating ? json(rating) : json({ message: 'Beoordelen kan na een geaccepteerd bod en afgeronde verkoop.' }, 403);
  }

  if (input?.action === 'read') {
    if (!isId(id) || !Array.isArray(input.ids) || input.ids.length > 100 || !input.ids.every(isId)) {
      return json({ message: 'Ongeldige berichten.' }, 400);
    }
    await sql`
      UPDATE public.listing_messages m SET read_at = now()
      FROM public.listing_conversations c
      WHERE c.id = ${id} AND m.conversation_id = c.id AND ${user.id} IN (c.buyer_id, c.seller_id)
        AND m.sender_id <> ${user.id} AND m.id = ANY(${input.ids}::uuid[]) AND m.read_at IS NULL
    `;
    return json({ ok: true });
  }

  if (input?.action === 'offer') {
    const { operation, messageId, offerId, listingId } = input;
    const setsAmount = operation === 'offer' || operation === 'counter';
    const amount = typeof input.amount === 'string' ? input.amount.trim().replace(',', '.') : '';
    if (!['offer', 'counter', 'accept', 'decline', 'withdraw'].includes(operation) || !isId(messageId) ||
      (operation !== 'offer' && !isId(offerId)) ||
      (setsAmount && (!/^\d{1,9}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0))) {
      return json({ message: 'Controleer het bod. Vul een bedrag groter dan SRD 0 in, met maximaal twee decimalen.' }, 400);
    }
    if ((id !== null && !isId(id)) || (id === null && (operation !== 'offer' || !isId(listingId)))) return missing();

    if (id === null) {
      const [example] = await sql`SELECT 1 FROM public.listings WHERE id = ${listingId} AND is_example`;
      if (example) return json({ message: 'Deze voorbeeldadvertentie is niet te koop.' }, 409);
    }

    const [result] = await sql`
      SELECT * FROM public.act_on_listing_offer(
        ${user.id}, ${id}, ${id === null ? listingId : null}, ${messageId}, ${operation},
        ${setsAmount ? amount : null}, ${operation === 'offer' ? null : offerId}
      )
    `;
    switch (result.outcome) {
      case 'ok': return json({ id: result.id });
      case 'missing': return missing();
      case 'forbidden': return json({ message: 'Je kunt deze actie niet uitvoeren.' }, 403);
      case 'closed': return json({ message: 'Deze advertentie staat niet open voor biedingen.' }, 409);
      case 'agreed': return json({ message: 'Voor deze advertentie is al een bod geaccepteerd.' }, 409);
      case 'pending': return json({ message: 'Er staat al een bod open in dit gesprek.' }, 409);
      default: return json({ message: 'Dit bod is intussen gewijzigd. Bekijk de bijgewerkte status.' }, 409);
    }
  }

  const body = typeof input?.body === 'string' ? input.body.trim() : '';
  if (!isId(input?.messageId) || !body || body.length > 2000) {
    return json({ message: 'Schrijf een bericht van maximaal 2000 tekens.' }, 400);
  }
  const messageId = input.messageId;
  if (id === null && !isId(input.listingId)) return missing();
  if (id !== null && !isId(id)) return missing();

  const thread = id === null
    ? sql`
      INSERT INTO public.listing_conversations (listing_id, buyer_id, seller_id)
      SELECT id, ${user.id}, owner_id FROM public.listings
      WHERE id = ${input.listingId} AND owner_id <> ${user.id} AND status = 'active' AND NOT is_example
      ON CONFLICT (listing_id, buyer_id) DO UPDATE SET buyer_id = EXCLUDED.buyer_id
      RETURNING id
    `
    : sql`
      SELECT c.id FROM public.listing_conversations c JOIN public.listings l ON l.id = c.listing_id
      WHERE c.id = ${id} AND ${user.id} IN (c.buyer_id, c.seller_id) AND l.status <> 'removed'
    `;
  const [saved] = await sql`
    WITH thread AS (${thread})
    INSERT INTO public.listing_messages (id, conversation_id, sender_id, body)
    SELECT ${messageId}, id, ${user.id}, ${body} FROM thread
    ON CONFLICT (id) DO UPDATE SET body = listing_messages.body
      WHERE listing_messages.conversation_id = EXCLUDED.conversation_id
        AND listing_messages.sender_id = EXCLUDED.sender_id AND listing_messages.body = EXCLUDED.body
    RETURNING conversation_id AS id
  `;
  return saved ? json(saved) : missing();
}
