import { createPublicKey, verify } from 'node:crypto';
import { authEmail } from '../server/auth-email.js';

const reply = (status: number) => Response.json({ success: status===200 }, { status, headers: { 'Cache-Control': 'no-store' } });
const token = /^[A-Za-z0-9_-]+$/;
type SigningJwk = JsonWebKey & { kid?: string };
let cache: { keys: SigningJwk[]; at: number } | undefined;

async function signingKey(authUrl: string, kid: string) {
  const find = (keys: SigningJwk[]) => keys.find(key => key?.kid===kid && key.kty==='OKP' && key.crv==='Ed25519');
  const age=cache ? Date.now()-cache.at : Infinity;
  const cached=cache && find(cache.keys);
  if (cached && age<300_000) return cached;
  if (age<15_000) return;
  const res=await fetch(authUrl.replace(/\/$/,'')+'/.well-known/jwks.json',{redirect:'error',signal:AbortSignal.timeout(4_000)});
  if (!res.ok) throw new Error('Auth key refresh failed');
  const keys: unknown=(await res.json()).keys;
  if (!Array.isArray(keys)) return;
  cache={ keys, at:Date.now() };
  return find(keys);
}

async function authentic(body: string, headers: Headers, authUrl: string) {
  const signature = headers.get('neon-better-auth-signature') ?? '';
  const kid = headers.get('neon-better-auth-signature-kid');
  const timestamp = headers.get('neon-better-auth-timestamp') ?? '';
  const [protectedHeader, empty, proof, ...extra] = signature.split('.');
  if (!kid || !/^\d{13}$/.test(timestamp) || Math.abs(Date.now()-Number(timestamp))>300_000 ||
    empty!=='' || extra.length || !protectedHeader || !proof || !token.test(protectedHeader) || !token.test(proof)) return false;

  const header = JSON.parse(Buffer.from(protectedHeader,'base64url').toString('utf8'));
  if (header?.alg!=='EdDSA' || (header.kid && header.kid!==kid) || header.crit || header.b64===false) return false;
  const jwk=await signingKey(authUrl,kid);
  if (!jwk) return false;
  const payload = Buffer.from(timestamp+'.'+Buffer.from(body).toString('base64url')).toString('base64url');
  return verify(null,Buffer.from(protectedHeader+'.'+payload),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(proof,'base64url'));
}

export default {
  async fetch(request: Request) {
    if (request.method!=='POST') return reply(405);
    const { NEON_AUTH_URL, RESEND_API_KEY, SUKUFENI_AUTH_EMAIL_FROM }=process.env;
    if (process.env.VERCEL_ENV!=='production' || !NEON_AUTH_URL || !RESEND_API_KEY || !SUKUFENI_AUTH_EMAIL_FROM) return reply(503);
    const bytes=await request.arrayBuffer();
    if (bytes.byteLength>16_384) return reply(413);
    const raw=new TextDecoder().decode(bytes);
    if (!await authentic(raw,request.headers,NEON_AUTH_URL).catch(()=>false)) return reply(401);
    const event=JSON.parse(raw);
    const {otp_type:type,otp_code:code}=event?.event_data??{};
    const email=event?.user?.email;
    const id=event?.event_id;
    if (event?.event_type!=='send.otp' || typeof id!=='string' || !token.test(id) || id.length>128 ||
      typeof email!=='string' || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof type!=='string' || typeof code!=='string') return reply(400);
    const message=authEmail(type,code);
    if (!message) return reply(400);
    const result=await fetch('https://api.resend.com/emails',{
      method:'POST', redirect:'error', signal:AbortSignal.timeout(4_500),
      headers:{Authorization:'Bearer '+RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'sukufeni-auth/'+id},
      body:JSON.stringify({from:SUKUFENI_AUTH_EMAIL_FROM,to:[email],...message}),
    }).catch(()=>null);
    if (!result?.ok) console.error('SukuFeni auth mail delivery failed', result?.status ?? 'network');
    return reply(result?.ok ? 200 : 502);
  },
};
