export function sukufeniMailConfigured() {
  return process.env.VERCEL_ENV === 'production' && !!process.env.RESEND_API_KEY && !!process.env.SUKUFENI_AUTH_EMAIL_FROM;
}

export async function sendSukuFeniMail(email: string, message: { subject: string; text: string; html: string }, key: string) {
  if (!sukufeniMailConfigured()) return { accepted: false, uncertain: false };
  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4500),
    headers: {
      Authorization: 'Bearer ' + process.env.RESEND_API_KEY,
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    },
    body: JSON.stringify({ from: process.env.SUKUFENI_AUTH_EMAIL_FROM, to: [email], ...message }),
  }).catch(() => null);
  if (!result?.ok) {
    console.error('SukuFeni mail send failed', result?.status ?? 'network');
    return { accepted: false, uncertain: !result || result.status >= 500 || result.status === 409 };
  }
  const body = await result.json().catch(() => null);
  return { accepted: true, providerId: typeof body?.id === 'string' ? body.id : null };
}

export async function reminderMailEvent(id: string | null) {
  if (!id || !/^[a-f0-9-]{36}$/i.test(id) || !sukufeniMailConfigured()) return null;
  const result = await fetch('https://api.resend.com/emails/' + id, {
    redirect: 'error', signal: AbortSignal.timeout(3500),
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY },
  }).catch(() => null);
  if (!result?.ok) return null;
  const body = await result.json().catch(() => null);
  return typeof body?.last_event === 'string' ? body.last_event : null;
}
