import { neon } from '@neondatabase/serverless';
import { personName, nameError } from './names.js';
const routes: Record<string, string> = {
  session: 'get-session',
  register: 'sign-up/email',
  login: 'sign-in/email',
  logout: 'sign-out',
};

export async function auth(request: Request, action: string) {
  if (!Object.hasOwn(routes, action)) return new Response(null, { status: 404 });
  const method = action === 'session' ? 'GET' : 'POST';
  if (request.method !== method) return new Response(null, { status: 405 });
  const base = process.env.NEON_AUTH_URL;
  if (!base) throw new Error('NEON_AUTH_URL ontbreekt');
  const headers = new Headers({ origin: new URL(request.url).origin });
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);
  if (method === 'POST') headers.set('content-type', 'application/json');
  let body = method === 'POST' ? await request.text() : undefined;
  if (action === 'register') {
    const data = body ? await new Response(body).json().catch(() => null) : null;
    const name = personName(data?.name);
    if (!name) return Response.json({ message: nameError }, { status:400 });
    body = JSON.stringify({name, email:data.email, password:data.password});
  }
  const upstream = await fetch(`${base}/${routes[action]}`, {
    method,
    headers,
    body,
    cache: 'no-store',
    redirect: 'error',
  });
  const outgoing = new Headers({ 'cache-control': 'no-store', 'content-type': 'application/json' });
  for (const value of upstream.headers.getSetCookie()) {
    outgoing.append('set-cookie', value.replace(/;\s*Domain=[^;]*/gi, '').replace(/;\s*Path=[^;]*/gi, '') + '; Path=/');
  }
  if (!upstream.ok) {
    const error = action === 'login' || (action === 'register' && upstream.status === 422)
      ? await upstream.json().catch(() => null) : null;
    const message = error?.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' || error?.code === 'USER_ALREADY_EXISTS'
      ? 'Er bestaat al een account met dit e-mailadres. Kies Ik heb al een account om in te loggen.'
      : error?.code === 'BANNED_USER' ? 'Dit account is geblokkeerd.'
      : upstream.status === 429 ? 'Probeer het over een paar minuten opnieuw.' :
      action === 'login' ? 'Inloggen is niet gelukt. Controleer je e-mailadres en wachtwoord.' :
      'Deze actie is niet gelukt. Controleer je gegevens en probeer opnieuw.';
    return Response.json({ message }, { status: upstream.status, headers: outgoing });
  }
  const data = await upstream.json();
  const user = data?.user;
  if (user?.id) {
    const sql = neon(process.env.DATABASE_URL!);
    const [row] = await sql`
      SELECT coalesce(banned AND ("banExpires" IS NULL OR "banExpires">now()),false) AS blocked
      FROM neon_auth."user" WHERE id=${user.id}
    `;
    if (!row || row.blocked) {
      const responseHeaders = { 'cache-control': 'no-store' };
      return action === 'session'
        ? Response.json({ user: null }, { headers: responseHeaders })
        : Response.json({ message: 'Dit account is geblokkeerd.' }, { status: 403, headers: responseHeaders });
    }
  }
  return Response.json({ user: user ? { id: user.id, name: user.name, email: user.email } : null }, { headers: outgoing });
}

export async function currentUser(request: Request): Promise<{ id: string } | null> {
  const response = await auth(new Request(request.url, { headers: request.headers }), 'session');
  if (!response.ok && response.status !== 401) throw new Error('Sessiecontrole mislukt');
  const data = await response.json();
  return typeof data.user?.id === 'string' ? data.user : null;
}
