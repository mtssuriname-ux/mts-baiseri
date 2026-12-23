import { Pool, type NeonQueryFunction, type PoolClient } from '@neondatabase/serverless';
import { currentUser } from './auth.js';
import { isRegistrationAdmin } from './admin-registrations.js';
import { drawRaffle, type Ticket } from './raffle-draw.js';
import { raffleMedia } from '../src/raffle-media.js';
import { raffleCode, rafflePrizes, type RaffleStatus } from '../src/raffle.js';

type Sql = NeonQueryFunction<false, false>;
type Edition = {
  status: 'draft' | 'active' | 'frozen' | 'drawn' | 'published';
  approved: boolean; started: boolean; closed: boolean; draw_time: boolean; publish_time: boolean;
  terms: string; terms_version: string;
  policy: { requireConsent: boolean; tooFew: string; reserves: number; claimDays: number };
};
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const error = (message: string, status = 409) => json({ message }, status);
export const raffleEnabled = () => process.env.VERCEL_ENV === 'production' && process.env.SUKUFENI_RAFFLE_ENABLED === '1' && raffleMedia;
const safeReason = (value: unknown) => typeof value === 'string' && value.trim().length >= 4 && value.length <= 500;

function publicStatus(c?: Edition): RaffleStatus {
  if (!c?.approved) return 'draft';
  return c.status === 'active' ? c.closed ? 'closed' : c.started ? 'open' : 'scheduled' : c.status;
}

async function scopedTransaction(work: (client: PoolClient) => Promise<Response>) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const response = await work(client);
      await client.query(response.ok ? 'COMMIT' : 'ROLLBACK');
      return response;
    } catch (failure) {
      await client.query('ROLLBACK').catch(() => {});
      throw failure;
    } finally { client.release(); }
  } finally { await pool.end(); }
}

function loadEdition(sql: Sql) {
  return sql`SELECT status,terms,terms_version,policy, public.market_raffle_is_approved(c) AS approved,
    clock_timestamp() >= starts_at AS started, clock_timestamp() >= closes_at AS closed,
    clock_timestamp() >= draws_at AS draw_time,clock_timestamp() >= publishes_at AS publish_time
    FROM public.market_raffles c WHERE code=${raffleCode}`;
}

async function operator(sql: Sql, id: string) {
  if (!await isRegistrationAdmin(sql,id)) return false;
  const [member] = await sql`SELECT 1 FROM public.market_raffle_operators WHERE user_id=${id}::uuid`;
  return !!member;
}

async function publicView(sql: Sql, c: Edition, user?: string) {
  const status = publicStatus(c);
  if (status === 'draft') return json({ status });
  const useFinalTickets = status === 'frozen' || status === 'drawn' || status === 'published';
  const [entry] = user ? await sql`SELECT e.lots AS count,e.basis, b.user_id IS NOT NULL AS business,
      CASE WHEN ${useFinalTickets} THEN array(SELECT t.ticket FROM public.market_raffle_tickets t
        WHERE t.code=${raffleCode} AND t.user_id=p.id ORDER BY t.serial)
      ELSE array(SELECT t.ticket FROM public.market_raffle_ticket_codes t
        WHERE t.code=${raffleCode} AND t.user_id=p.id AND t.serial<=e.lots ORDER BY t.serial)
      END AS "ticketCodes",
      (SELECT slot FROM public.market_raffle_awards a WHERE a.code=${raffleCode} AND a.user_id=${user}::uuid
        AND a.stage NOT IN ('expired','unclaimed')) AS won,
      (SELECT slot FROM public.market_raffle_notices n WHERE n.code=${raffleCode} AND n.user_id=${user}::uuid
        AND read_at IS NULL) AS unread
    FROM (SELECT ${user}::uuid AS id) p
    LEFT JOIN public.market_raffle_entries e ON e.code=${raffleCode} AND e.user_id=p.id
    LEFT JOIN public.market_business_profiles b ON b.user_id=p.id` : [];
  const awards = status === 'published' ? await sql`SELECT slot,ticket FROM public.market_raffle_awards
    WHERE code=${raffleCode} AND stage NOT IN ('expired','unclaimed') ORDER BY slot` : undefined;
  return json({ status, terms: c.terms, version: c.terms_version, awards, mediaReady: raffleMedia,
    position: entry ? {
      count: useFinalTickets ? entry.ticketCodes.length : (entry.count ?? 0),
      business: entry.basis?.business ?? entry.business, avatar: !!entry.basis?.avatar, cover: !!entry.basis?.cover,
      reason: entry.basis?.reason ?? 'product', ticketCodes: entry.ticketCodes,
      result: status === 'published' ? rafflePrizes[Number(entry.won) - 1] ?? null : undefined,
    } : undefined,
    pendingNotice: status === 'published' && entry?.unread && entry.won ? { slot: entry.unread } : undefined,
  });
}

async function adminView(sql: Sql, c: Edition, page: number) {
  const [stats, entries, awards, audit, reserves] = await Promise.all([
    sql`SELECT count(*) FILTER(WHERE lots>0)::int AS participants,
      count(*) FILTER(WHERE lots>0 AND NOT (basis->>'business')::boolean)::int AS private,
      count(*) FILTER(WHERE lots>0 AND (basis->>'business')::boolean)::int AS business,
      coalesce(sum(lots),0)::int AS tickets,
      count(*) FILTER(WHERE basis->>'reason' IN ('blocked','excluded','verification','existing','logo_review'))::int AS exceptions
      FROM public.market_raffle_entries WHERE code=${raffleCode}`,
    sql`SELECT user_id AS id,lots AS count,basis->>'reason' AS reason,basis->>'listing' AS listing,
      (basis->>'business')::boolean AS business,(basis->>'avatar')::boolean AS avatar,(basis->>'cover')::boolean AS cover
      FROM public.market_raffle_entries WHERE code=${raffleCode} ORDER BY checked_at DESC,user_id LIMIT 31 OFFSET ${page * 30}`,
    sql`SELECT slot,ticket,stage,contacted_at AS "contactedAt" FROM public.market_raffle_awards WHERE code=${raffleCode} ORDER BY slot`,
    sql`SELECT action,reason,recorded_at AS at FROM public.market_raffle_audit WHERE code=${raffleCode} ORDER BY id DESC LIMIT 15`,
    sql`SELECT count(*)::int AS count FROM public.market_raffle_reserves WHERE code=${raffleCode} AND NOT consumed`,
  ]);
  return json({ status: publicStatus(c), approved: c.approved, canDraw: c.status === 'frozen' && c.draw_time,
    canPublish: c.status === 'drawn' && c.publish_time, admin: true, stats: stats[0], entries: entries.slice(0,30),
    more: entries.length>30, awards, audit, reserveCount: reserves[0]?.count ?? 0 });
}

async function audit(client: PoolClient, actor: string, action: string, reason: string, detail: object = {}) {
  await client.query('INSERT INTO public.market_raffle_audit(code,operator,action,reason,detail) VALUES($1,$2,$3,$4,$5)',
    [raffleCode,actor,action,reason,JSON.stringify(detail)]);
}

async function review(client: PoolClient, actor: string, c: Edition, body: Record<string, unknown>) {
  const { id, review: decision, reason } = body;
  if (c.status !== 'active' || c.closed || !c.started) return error('De beoordelingstermijn is gesloten.');
  if (typeof id !== 'string' || !uuid.test(id) || !safeReason(reason) ||
      !['exclude','restore','verify','approve-logo','revoke-logo'].includes(String(decision))) return error('Controleer account, besluit en reden.',400);
  const found = await client.query('SELECT 1 FROM public.market_raffle_entries WHERE code=$1 AND user_id=$2',[raffleCode,id]);
  if (!found.rowCount) return error('Deelname ontbreekt.',404);
  if (decision === 'approve-logo') {
    const { rows } = await client.query('SELECT avatar_path,cover_path FROM public.market_profile_appearance WHERE user_id=$1',[id]);
    if (!rows[0]?.avatar_path || !rows[0]?.cover_path) return error('Het profiel mist een afbeelding.');
    await client.query(`INSERT INTO public.market_raffle_reviews(code,user_id,avatar_approved,cover_approved) VALUES($1,$2,$3,$4)
      ON CONFLICT(code,user_id) DO UPDATE SET avatar_approved=excluded.avatar_approved,cover_approved=excluded.cover_approved`,
    [raffleCode,id,rows[0].avatar_path,rows[0].cover_path]);
  } else {
    await client.query(`INSERT INTO public.market_raffle_reviews(code,user_id,excluded,verified) VALUES($1,$2,$3,$4)
      ON CONFLICT(code,user_id) DO UPDATE SET
        excluded=CASE WHEN $5 IN ('exclude','restore') THEN excluded.excluded ELSE market_raffle_reviews.excluded END,
        verified=CASE WHEN $5='verify' THEN true ELSE market_raffle_reviews.verified END,
        avatar_approved=CASE WHEN $5='revoke-logo' THEN NULL ELSE market_raffle_reviews.avatar_approved END,
        cover_approved=CASE WHEN $5='revoke-logo' THEN NULL ELSE market_raffle_reviews.cover_approved END`,
    [raffleCode,id,decision==='exclude',decision==='verify',decision]);
  }
  await client.query('SELECT public.market_raffle_capture($1,$2,true)',[raffleCode,id]);
  await audit(client,actor,String(decision),String(reason).trim(),{ participant: id });
  return json({ ok: true });
}

async function performDraw(client: PoolClient, c: Edition, actor: string) {
  if (c.status === 'drawn' || c.status === 'published') {
    const { rows } = await client.query('SELECT slot,ticket FROM public.market_raffle_awards WHERE code=$1 ORDER BY slot',[raffleCode]);
    return json({ ok: true, awards: rows });
  }
  if (c.status !== 'frozen' || !c.draw_time) return error('De trekking kan pas op 3 januari na het vastleggen van de loten.');
  const { rows } = await client.query<Ticket>('SELECT user_id,ticket,serial FROM public.market_raffle_tickets WHERE code=$1 ORDER BY user_id,serial',[raffleCode]);
  const people = new Set(rows.map(x => x.user_id)).size;
  if (!people || (people < rafflePrizes.length && c.policy.tooFew !== 'award-available')) return error('Te weinig geldige deelnemers voor de afgesproken trekking.');
  const steps = drawRaffle(rows,rafflePrizes.length,Number(c.policy.reserves));
  await client.query('INSERT INTO public.market_raffle_draws(code,operator,steps,original_order) VALUES($1,$2,$3,$4)',
    [raffleCode,actor,JSON.stringify(steps),JSON.stringify(rows.map(x => x.ticket))]);
  for (const step of steps) {
    if (step.kind === 'prize') {
      await client.query('INSERT INTO public.market_raffle_awards(code,slot,user_id,ticket) VALUES($1,$2,$3,$4)',
        [raffleCode,step.order,step.user,step.ticket]);
    } else {
      await client.query('INSERT INTO public.market_raffle_reserves(code,rank,user_id,ticket) VALUES($1,$2,$3,$4)',
        [raffleCode,step.order,step.user,step.ticket]);
    }
  }
  await client.query("UPDATE public.market_raffles SET status='drawn' WHERE code=$1",[raffleCode]);
  await audit(client,actor,'draw','Uitslag vastgelegd',{ people, tickets: rows.length, prizes: steps.filter(x => x.kind === 'prize').length });
  return json({ ok: true, awards: steps.filter(x => x.kind === 'prize').map(x => ({ slot: x.order, ticket: x.ticket })) });
}

async function notifyWinner(client: PoolClient, user: string, slot: number) {
  await client.query('INSERT INTO public.market_raffle_notices(code,user_id,slot) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
    [raffleCode,user,slot]);
}

async function updatePrize(client: PoolClient, actor: string, c: Edition, body: Record<string, unknown>) {
  const { op, slot, reason } = body;
  if (c.status !== 'published') return error('Publiceer de uitslag eerst.');
  if (typeof slot !== 'number' || !Number.isInteger(slot) || slot<1 || slot>rafflePrizes.length || !safeReason(reason)) return error('Kies een prijs en geef een reden op.',400);
  const { rows } = await client.query(`SELECT stage,user_id,ticket,contacted_at,clock_timestamp() >=
    contacted_at + make_interval(days => $3::int) AS claim_expired FROM public.market_raffle_awards WHERE code=$1 AND slot=$2`,
  [raffleCode,slot,Number(c.policy.claimDays)]);
  const award = rows[0];
  if (!award) return error('Prijs ontbreekt.',404);
  if (op === 'promote') {
    if (!award.claim_expired || award.stage !== 'contacted') return error('De claimtermijn loopt nog of de prijs is al afgehandeld.');
    const { rows: reserves } = await client.query(`SELECT rank,r.user_id,ticket,
      u.id IS NOT NULL AND NOT coalesce(u.banned,false) AS eligible FROM public.market_raffle_reserves r
      LEFT JOIN neon_auth."user" u ON u.id=r.user_id WHERE code=$1 AND NOT consumed ORDER BY rank`,[raffleCode]);
    const reserve = reserves.find(x => x.eligible);
    for (const item of reserves.slice(0,reserve ? reserves.indexOf(reserve)+1 : reserves.length)) {
      await client.query('UPDATE public.market_raffle_reserves SET consumed=true WHERE code=$1 AND rank=$2',[raffleCode,item.rank]);
      if (!item.eligible) await audit(client,actor,'skip-reserve','Account niet meer beschikbaar',{ slot, rank: item.rank });
    }
    if (reserve) {
      await client.query(`UPDATE public.market_raffle_awards SET user_id=$3,ticket=$4,stage='selected',contacted_at=NULL
        WHERE code=$1 AND slot=$2`,[raffleCode,slot,reserve.user_id,reserve.ticket]);
      await notifyWinner(client,reserve.user_id,slot);
    } else {
      await client.query("UPDATE public.market_raffle_awards SET stage='unclaimed' WHERE code=$1 AND slot=$2",[raffleCode,slot]);
    }
    await audit(client,actor,'promote',String(reason).trim(),{ slot, previous: award.ticket, replacement: reserve?.ticket ?? null });
  } else {
    const previous: Record<string,string> = { contacted:'selected',accepted:'contacted',issued:'accepted',received:'issued' };
    if (typeof op !== 'string' || previous[op] !== award.stage || (op==='accepted' && award.claim_expired)) return error('Deze stap past niet bij de huidige prijsstatus.');
    await client.query(`UPDATE public.market_raffle_awards SET stage=$3,
      contacted_at=CASE WHEN $3='contacted' THEN clock_timestamp() ELSE contacted_at END WHERE code=$1 AND slot=$2`,
    [raffleCode,slot,op]);
    await audit(client,actor,op,String(reason).trim(),{ slot,ticket:award.ticket });
  }
  return json({ ok: true });
}

async function adminCommand(actor: string, body: Record<string, unknown>) {
  return scopedTransaction(async client => {
    const { rows } = await client.query<Edition>(`SELECT c.*, public.market_raffle_is_approved(c) AS approved,
      clock_timestamp() >= starts_at AS started,clock_timestamp() >= closes_at AS closed,
      clock_timestamp() >= draws_at AS draw_time,clock_timestamp() >= publishes_at AS publish_time
      FROM public.market_raffles c WHERE code=$1 FOR UPDATE`,[raffleCode]);
    const c = rows[0];
    const { rowCount } = await client.query(`SELECT 1 FROM public.market_raffle_operators o JOIN public.market_admins a ON a.user_id=o.user_id
      JOIN neon_auth."user" u ON u.id=o.user_id WHERE o.user_id=$1 AND u."emailVerified" AND NOT coalesce(u.banned,false)`,[actor]);
    if (!rowCount) return error('Je hebt geen toegang tot dit beheer.',403);
    if (!c?.approved) return error('De actievoorwaarden zijn nog niet goedgekeurd.');
    if (body.op === 'review') return review(client,actor,c,body);
    if (body.op === 'freeze' && body.confirm === 'LOTEN VASTLEGGEN') {
      const { rows: result } = await client.query('SELECT public.market_raffle_freeze($1,$2) AS ok',[raffleCode,actor]);
      return result[0]?.ok ? json({ ok: true }) : error('Loten kunnen pas na sluiting worden vastgelegd.');
    }
    if (body.op === 'draw' && body.confirm === 'TREK WINNAARS') return performDraw(client,c,actor);
    if (body.op === 'publish' && body.confirm === 'MAAK WINNAARS BEKEND') {
      if (c.status === 'published') return json({ ok: true });
      if (c.status !== 'drawn' || !c.publish_time) return error('De uitslag kan pas op het geplande tijdstip worden gepubliceerd.');
      const { rows: awards } = await client.query('SELECT user_id,slot FROM public.market_raffle_awards WHERE code=$1 ORDER BY slot',[raffleCode]);
      for (const award of awards) await notifyWinner(client,award.user_id,award.slot);
      await client.query("UPDATE public.market_raffles SET status='published' WHERE code=$1",[raffleCode]);
      await audit(client,actor,'publish','Bekendmaking vrijgegeven',{ prizes: awards.length });
      return json({ ok: true });
    }
    if (['contacted','accepted','issued','received','promote'].includes(String(body.op))) return updatePrize(client,actor,c,body);
    return error('Bevestig de actie met de getoonde tekst.',400);
  });
}

export async function raffleRequest(request: Request,url: URL,sql: Sql) {
  const mode = url.searchParams.get('mode');
  const [edition] = await loadEdition(sql) as Edition[];
  if (mode === 'summary' && request.method === 'GET') return json({ status: publicStatus(edition) });
  const needsAdmin = mode === 'admin' || mode === 'export';
  const user = await currentUser(request);
  if (mode === 'access' && request.method === 'GET') return json({ allowed:!!user && await operator(sql,user.id) });
  if (needsAdmin && (!user || !await operator(sql,user.id))) return error('Je hebt geen toegang tot dit beheer.',user?403:401);
  if (request.method === 'GET') {
    if (mode === 'admin') return edition ? adminView(sql,edition,Math.min(10000,Math.max(0,Number.parseInt(url.searchParams.get('page') ?? '',10)||0))) : error('Editie niet gevonden.',404);
    if (mode === 'export') {
      if (!edition?.approved || !['frozen','drawn','published'].includes(edition.status)) return error('Leg de loten eerst vast.');
      const tickets = await sql`SELECT ticket, dense_rank() OVER (ORDER BY user_id) AS participant, serial
        FROM public.market_raffle_tickets WHERE code=${raffleCode} ORDER BY user_id,serial`;
      const csv = ['lotcode,deelnemer,volgnummer', ...tickets.map(x => `${x.ticket},${x.participant},${x.serial}`)].join('\r\n');
      return new Response(csv,{ headers: { 'cache-control':'no-store','content-type':'text/csv; charset=utf-8',
        'content-disposition':'attachment; filename="kerstloting-loten.csv"' } });
    }
    if (!edition?.approved) return json({ status:'draft' });
    return publicView(sql,edition,user?.id);
  }
  if (request.method !== 'POST') return error('Methode niet toegestaan.',405);
  if (!user) return error('Log in om verder te gaan.',401);
  const origin = request.headers.get('origin');
  if ((origin && origin !== url.origin) || !request.headers.get('content-type')?.startsWith('application/json')) return error('Ongeldige aanvraag.',400);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return error('Ongeldige aanvraag.',400);
  if (!edition?.approved) return error('De actievoorwaarden zijn nog niet goedgekeurd.');
  if (mode === 'admin') {
    if (body.op === 'reconcile') {
      if (publicStatus(edition) !== 'open') return error('Herberekenen kan tijdens de deelnameperiode.');
      if (body.after && (typeof body.after !== 'string' || !uuid.test(body.after))) return error('Ongeldige paginering.',400);
      const [result] = await sql`WITH batch AS MATERIALIZED (
        SELECT DISTINCT l.owner_id::uuid AS id FROM public.listings l JOIN neon_auth."user" u ON u.id::text=l.owner_id
        JOIN public.market_raffles c ON c.code=${raffleCode} AND l.created_at>=c.starts_at
        WHERE l.owner_id::uuid > coalesce(${body.after ?? null}::uuid,'00000000-0000-0000-0000-000000000000') ORDER BY id LIMIT 101
      ), work AS MATERIALIZED (
        SELECT id,public.market_raffle_capture(${raffleCode},id) FROM batch ORDER BY id LIMIT 100
      ) SELECT count(*)::int AS processed,CASE WHEN (SELECT count(*) FROM batch)>100 THEN (SELECT id FROM work ORDER BY id DESC LIMIT 1) END AS next
      FROM work`;
      return json(result);
    }
    return adminCommand(user.id,body);
  }
  if (body.op === 'read-notice' && edition.status === 'published') {
    await sql`UPDATE public.market_raffle_notices SET read_at=coalesce(read_at,clock_timestamp())
      WHERE code=${raffleCode} AND user_id=${user.id}::uuid`;
    return json({ ok:true });
  }
  if (body.op === 'accept' && edition.policy.requireConsent && body.version === edition.terms_version && publicStatus(edition) === 'open') {
    return scopedTransaction(async client => {
      const { rows } = await client.query(`SELECT 1 FROM public.market_raffles c WHERE code=$1 AND status='active'
        AND terms_version=$2 AND clock_timestamp()<closes_at AND public.market_raffle_is_approved(c) FOR SHARE`,[raffleCode,body.version]);
      if (!rows.length) return error('De voorwaarden of deelnameperiode zijn gewijzigd.');
      await client.query('INSERT INTO public.market_raffle_consents(code,user_id,terms_version) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        [raffleCode,user.id,body.version]);
      await client.query('SELECT public.market_raffle_capture($1,$2,true)',[raffleCode,user.id]);
      return json({ ok:true });
    });
  }
  return error('Deze actie is niet beschikbaar.',400);
}
