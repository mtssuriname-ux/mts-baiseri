import { createHash, createHmac } from 'node:crypto';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';
import { verifyReferral } from './referrals.js';

const reply = (value:object,status=200) => Response.json(value,{status,headers:{'cache-control':'no-store'}});
const fail = (message:string,status=400) => reply({message},status);
const invalid = () => fail('De code is onjuist of verlopen. Controleer de code of vraag een nieuwe aan.');
const later = () => fail('Verificatie is nu niet beschikbaar. Probeer later opnieuw.',503);

export async function verification(request:Request, sql:NeonQueryFunction<false,false>) {
  const user = await currentUser(request);
  if (!user) return fail('Log eerst in.',401);
  const [account] = await sql`SELECT email,"emailVerified" AS email_ok,
    EXISTS(SELECT 1 FROM public.market_verification WHERE owner_id=${user.id}
      AND channel='whatsapp' AND verified_at IS NOT NULL) AS phone_ok
    FROM neon_auth."user" WHERE id::text=${user.id}`;
  if (!account) return fail('Log opnieuw in.',401);
  const { TWILIO_ACCOUNT_SID:sid,TWILIO_AUTH_TOKEN:token,TWILIO_VERIFY_SERVICE_SID:service,
    PHONE_HASH_KEY:key, NEON_AUTH_URL:base } = process.env;
  const whatsapp = Boolean(sid && token && service && key && key.length >= 32);
  if (request.method === 'GET') return reply({email:account.email_ok,phone:account.phone_ok,whatsapp});
  if (request.method !== 'POST') return fail('Ongeldige aanvraag.',405);
  const input = await request.json().catch(() => null);
  const { channel, operation, code } = input ?? {};
  if (!['email','whatsapp'].includes(channel) || !['send','check'].includes(operation)) return fail('Ongeldige aanvraag.');
  const phone = channel === 'whatsapp';
  if (phone && !whatsapp) return later();
  if (phone ? account.phone_ok : account.email_ok) {
    if (!phone) await verifyReferral(sql,user.id).catch(() => console.error('Referral verification could not be recorded'));
    return reply({verified:true});
  }
  const target = phone ? String(input.phone ?? '').replace(/[ ()-]/g,'') : account.email;
  if (phone && !/^\+597\d{7}$/.test(target)) return fail('Gebruik +597 met je mobiele nummer van 7 cijfers.');
  const hash = (phone ? createHmac('sha256',key!) : createHash('sha256')).update(target).digest('hex');
  const send = operation === 'send';
  if (!send && (typeof code !== 'string' || !/^\d{4,10}$/.test(code))) return invalid();
  const [state] = send ? await sql`
    INSERT INTO public.market_verification AS v(owner_id,channel,target_hash)
      VALUES(${user.id},${channel},${hash})
    ON CONFLICT(owner_id,channel) DO UPDATE SET sent_at=now(),attempts=0,challenge=null,target_hash=excluded.target_hash,
      sends=CASE WHEN v.window_start < now()-interval '1 hour' THEN 1 ELSE v.sends+1 END,
      window_start=CASE WHEN v.window_start < now()-interval '1 hour' THEN now() ELSE v.window_start END
    WHERE v.verified_at IS NULL AND v.sent_at < now()-interval '60 seconds'
      AND (v.sends < 4 OR v.window_start < now()-interval '1 hour')
    RETURNING sent_at::text AS stamp, challenge`
    : await sql`UPDATE public.market_verification SET attempts=attempts+1
      WHERE owner_id=${user.id} AND channel=${channel} AND target_hash=${hash}
      AND attempts<5 AND sent_at > now()-interval '10 minutes' AND challenge IS NOT NULL AND verified_at IS NULL
      RETURNING sent_at::text AS stamp, challenge`;
  if (!state) return send ? fail('Wacht minstens één minuut. Je kunt vier codes per uur aanvragen.',429) : invalid();
  const options = {method:'POST',redirect:'error' as const,signal:AbortSignal.timeout(10000)};
  let challenge = 'email';
  try {
    const response = phone ? await fetch('https://verify.twilio.com/v2/Services/'+service+'/'+(send?'Verifications':'VerificationCheck'),{
      ...options,headers:{Authorization:'Basic '+Buffer.from(sid+':'+token).toString('base64')},
      body:new URLSearchParams(send ? {To:target,Channel:'whatsapp'} : {VerificationSid:state.challenge,Code:code})
    }) : await fetch(base+'/email-otp/'+(send?'send-verification-otp':'verify-email'),{
      ...options,headers:{'content-type':'application/json',origin:new URL(request.url).origin,cookie:request.headers.get('cookie') ?? ''},
      body:JSON.stringify(send ? {email:target,type:'email-verification'} : {email:target,otp:code})
    });
    if (!response.ok) return !send && response.status<500 ? invalid() : later();
    const result = await response.json();
    if (phone) {
      if (result.to !== target || result.channel !== 'whatsapp') return later();
      if (send) {
        if (!result.sid || result.status!=='pending') return later();
        challenge=result.sid;
      } else if (result.sid !== state.challenge || result.status !== 'approved') return invalid();
    } else if (send && result.success !== true) return later();
  } catch { return later(); }
  if (send) {
    await sql`UPDATE public.market_verification SET challenge=${challenge} WHERE owner_id=${user.id}
      AND channel=${channel} AND sent_at::text=${state.stamp}`;
    return reply({sent:true});
  }
  if (!phone) {
    const [verified] = await sql`SELECT 1 FROM neon_auth."user" WHERE id::text=${user.id} AND email=${target} AND "emailVerified"`;
    if (verified) await verifyReferral(sql,user.id).catch(() => console.error('Referral verification could not be recorded'));
    return verified ? reply({verified:true}) : invalid();
  }
  try {
    const [verified] = await sql`UPDATE public.market_verification SET verified_at=now(),challenge=null
      WHERE owner_id=${user.id} AND channel='whatsapp' AND target_hash=${hash} AND challenge=${state.challenge}
      AND sent_at::text=${state.stamp} RETURNING owner_id`;
    return verified ? reply({verified:true}) : invalid();
  } catch(error) {
    if (error instanceof Error && 'code' in error && error.code==='23505') return fail('Dit nummer is al gekoppeld.',409);
    throw error;
  }
}
