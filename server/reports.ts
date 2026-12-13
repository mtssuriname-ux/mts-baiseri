import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';

const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
const valid=(id:unknown):id is string=>typeof id==='string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);

export async function reports(request:Request,sql:NeonQueryFunction<false,false>) {
  const user=await currentUser(request);
  if (!user) return json({message:'Log eerst in.'},401);
  const body=request.method==='POST'?await request.json().catch(()=>null):null;
  if (body?.action==='report') {
    if ((!valid(body.thread) && !valid(body.listing)) || typeof body.details!=='string'||body.details.length>500 ||
        !['Oplichting','Intimidatie','Spam','Anders'].includes(body.reason)) return json({message:'Controleer je melding.'},400);
    const [target]=valid(body.thread)
      ? await sql`SELECT CASE WHEN buyer_id=${user.id} THEN seller_id ELSE buyer_id END AS subject
          FROM public.listing_conversations WHERE id=${body.thread} AND ${user.id} IN (buyer_id,seller_id)`
      : await sql`SELECT owner_id AS subject FROM public.listings WHERE id=${body.listing}
          AND owner_id<>${user.id} AND status='active' AND NOT is_example`;
    if (!target) return json({message:'Gebruiker niet beschikbaar.'},404);
    const [saved]=await sql`INSERT INTO public.user_reports(reporter,subject,reason,details)
      SELECT ${user.id},${target.subject},${body.reason},${body.details.trim()}
      WHERE (SELECT count(*) FROM public.user_reports WHERE reporter=${user.id} AND created_at>now()-interval '1 hour')<10
      ON CONFLICT DO NOTHING RETURNING id`;
    return saved?json({ok:true}):json({message:'Er staat al een melding open of je hebt te veel meldingen gedaan.'},409);
  }
  const [role]=await sql`SELECT 1 FROM public.market_moderators WHERE user_id=${user.id}`;
  if (!role) return json({message:'Geen toegang.'},403);
  if (request.method==='GET') {
    const reviewed=new URL(request.url).searchParams.get('reviewed')==='1';
    return json(await sql`SELECT r.id,r.subject,coalesce(p.name,u.name) AS name,r.reason,r.details,r.created_at,r.reviewed_at
      FROM public.user_reports r JOIN neon_auth."user" u ON u.id=r.subject
      LEFT JOIN public.market_profiles p ON p.owner_id=r.subject::text
      WHERE (r.reviewed_at IS NOT NULL)=${reviewed} AND r.subject<>${user.id}
      ORDER BY coalesce(r.reviewed_at,r.created_at) DESC LIMIT 100`);
  }
  if (body?.action!=='review'||!valid(body.id)) return json({message:'Ongeldige aanvraag.'},400);
  const [review]=await sql`UPDATE public.user_reports SET reviewer=${user.id},reviewed_at=now()
    WHERE id=${body.id} AND subject<>${user.id} AND reviewed_at IS NULL RETURNING id`;
  return review?json({ok:true}):json({message:'Melding niet beschikbaar.'},409);
}
