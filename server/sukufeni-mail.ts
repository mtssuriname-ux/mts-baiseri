export function sukufeniMailConfigured() {
  return process.env.VERCEL_ENV === 'production' && !!process.env.RESEND_API_KEY && !!process.env.SUKUFENI_AUTH_EMAIL_FROM;
}

export async function sendSukuFeniMail(email: string, message: { subject: string; text: string; html: string }, key: string) {
  if (!sukufeniMailConfigured()) return false;
  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4500),
    headers: {
      Authorization: 'Bearer ' + process.env.RESEND_API_KEY,
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    },
    body: JSON.stringify({ from: process.env.SUKUFENI_AUTH_EMAIL_FROM, to: [email], ...message }),
  }).catch(() => null);
  if (!result?.ok) console.error('SukuFeni mail send failed', result?.status ?? 'network');
  return !!result?.ok;
}
