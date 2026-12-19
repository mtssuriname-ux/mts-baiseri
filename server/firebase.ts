import { sign } from 'node:crypto';

const project = 'mekemoni-c82ad';
const audience = 'https://oauth2.googleapis.com/token';
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
let cached: { token:string; until:number } | undefined;
let pending: Promise<string> | undefined;

async function exchange() {
  let account;
  try {
    account = JSON.parse(process.env.FCM_SERVICE_ACCOUNT_JSON ?? '{}');
  } catch {
    console.error('FCM credential is not valid JSON');
    throw Error('FCM configuration invalid');
  }
  if (account?.project_id !== project || !account.client_email || !account.private_key) {
    console.error('FCM credential is missing required fields or belongs to another project');
    throw Error('FCM configuration missing');
  }
  const now = Math.floor(Date.now()/1000);
  const claims = {iss:account.client_email, scope:'https://www.googleapis.com/auth/firebase.messaging', aud:audience, iat:now, exp:now+3600};
  const input = encode({alg:'RS256',typ:'JWT'}) + '.' + encode(claims);
  let signature: Buffer;
  try {
    signature = sign('RSA-SHA256',Buffer.from(input),account.private_key);
  } catch {
    console.error('FCM service account private key could not sign the request');
    throw Error('FCM signing failed');
  }
  const assertion = input + '.' + signature.toString('base64url');
  const response = await fetch(audience,{method:'POST',signal:AbortSignal.timeout(4500),
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
  const data = await response.json();
  if (!response.ok || !data.access_token) {
    const reason = ['invalid_grant', 'invalid_client', 'unauthorized_client', 'invalid_scope'].includes(data.error)
      ? data.error : 'unknown';
    console.error('FCM OAuth token exchange failed', response.status, reason);
    throw Error('FCM authorization failed');
  }
  cached = {token:data.access_token,until:(now+Number(data.expires_in)-90)*1000};
  return cached.token;
}

export async function wakeAndroid(token:string) {
  const bearer = cached && cached.until>Date.now() ? cached.token :
    await (pending ??= exchange().finally(()=>{pending=undefined}));
  // Only wake the device. It checks session, ownership and unread state before displaying anything.
  const response = await fetch('https://fcm.googleapis.com/v1/projects/'+project+'/messages:send',{
    method:'POST',signal:AbortSignal.timeout(4500),
    headers:{authorization:'Bearer '+bearer,'content-type':'application/json'},
    body:JSON.stringify({message:{token,data:{refresh:'alerts'},android:{priority:'high',ttl:'3600s',collapse_key:'alerts'}}})
  });
  if(response.ok)return true;
  const result=await response.json().catch(()=>null);
  if(result?.error?.details?.some((detail:{errorCode:string})=>detail.errorCode==='UNREGISTERED'))return false;
  if(response.status===401)cached=undefined;
  const reason = result?.error?.details?.find((detail:{errorCode?:string})=>
    ['SENDER_ID_MISMATCH','THIRD_PARTY_AUTH_ERROR','INVALID_ARGUMENT','QUOTA_EXCEEDED'].includes(detail.errorCode ?? ''))?.errorCode;
  const googleReason = result?.error?.details?.find((detail: {reason?: string}) =>
    ['SERVICE_DISABLED', 'IAM_PERMISSION_DENIED', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT', 'CONSUMER_INVALID'].includes(detail.reason ?? '')
  )?.reason;
  const missingSendPermission = typeof result?.error?.message === 'string'
    && result.error.message.includes('cloudmessaging.messages.create');
  console.error('FCM HTTP v1 send failed', response.status,
    reason ?? googleReason ?? (missingSendPermission ? 'MESSAGES_CREATE_DENIED' : 'unclassified'));
  throw Error('FCM send failed');
}
