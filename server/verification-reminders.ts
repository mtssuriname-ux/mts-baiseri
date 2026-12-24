import { createHash } from 'node:crypto';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { marketplaceUrl } from '../src/listingLink.js';
import { referralCampaign } from '../src/referrals.js';
import { sendSukuFeniMail, sukufeniMailConfigured } from './sukufeni-mail.js';

type Sql = NeonQueryFunction<false, false>;
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (message: string, status: number) => reply({ message }, status);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
const verifyUrl = marketplaceUrl + '?view=bevestig-email';

function reminderMessage(name: string, closesAt: string | null) {
  const firstName = name.trim().split(/\s+/)[0];
  const subject = 'Welkom bij SukuFeni! Bevestig je e-mailadres';
  const greeting = firstName ? 'Hoi ' + firstName + '!' : 'Hoi!';
  const welcome = 'Leuk dat je erbij bent! Bevestig nog even je e-mailadres. Daarmee krijg je 25 extra advertentieplaatsen en kun je je profiel of winkel delen.';
  const instructions = 'Log in met je SukuFeni-account, kies Stuur code per e-mail en vul de code in. Kijk ook bij spam als je de code niet ziet.';
  const closing = 'Veel plezier met zoeken, kopen en verkopen op SukuFeni!\nGroetjes,\nTeam SukuFeni';
  const deadline = closesAt && new Intl.DateTimeFormat('nl-SR', {
    timeZone: 'America/Paramaribo', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(closesAt));
  const invitation = deadline ? [
    'Doe je mee met de SukuFeni Uitnodigingsactie? Deel na je bevestiging je eigen product, dienst of profiel via Delen, of gebruik je persoonlijke link onder Meer → SukuFeni Uitnodigingsactie.',
    'Een nieuw account telt één keer mee als iemand zich via jouw link aanmeldt en het e-mailadres uiterlijk ' + deadline + ' (Surinaamse tijd) bevestigt. Hoe meer geldige aanmeldingen je hebt, hoe hoger je komt op de ranglijst. De top drie wint SRD 750, SRD 500 of SRD 250.',
  ] : [];
  const text = [greeting, welcome, 'Bevestig je e-mailadres\n' + verifyUrl, instructions, ...invitation, closing].join('\n\n');
  const paragraphs = (lines: string[]) => lines.map(line =>
    '<p style="line-height:1.55">' + escapeHtml(line).replaceAll('\n', '<br>') + '</p>').join('');
  return {
    subject, text,
    html: `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#eef4ee;color:#16392b;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#fff;border-radius:14px">
<tr><td style="padding:20px;background:#19563e;color:#fff;font-weight:bold;font-size:22px">SukuFeni</td></tr>
<tr><td style="padding:20px"><h1 style="font-size:24px">${escapeHtml(greeting)}</h1>${paragraphs([welcome])}
<p><a href="${verifyUrl}" style="display:inline-block;background:#19563e;color:#fff;padding:12px 16px;border-radius:8px;font-weight:bold">Bevestig je e-mailadres</a></p>
${paragraphs([instructions, ...invitation, closing])}</td></tr></table></td></tr></table></body></html>`,
  };
}

export async function verificationReminder(sql: Sql, id: string, confirmation?: string) {
  const [account] = await sql`
    SELECT u.email, u.name, u."emailVerified" AS verified,
      coalesce(u.banned AND (u."banExpires" IS NULL OR u."banExpires" > now()), false) AS blocked,
      r.sent_at::text AS "sentAt", coalesce(r.sent_at > now() - interval '24 hours', false) AS cooldown,
      coalesce(r.locked_until > now(), false) AS locked, v.reminder,
      (SELECT c.closes_at::text FROM public.market_referral_campaigns c
        WHERE c.code = ${referralCampaign} AND c.approved_at <= now() AND c.starts_at <= now()
          AND c.closes_at > now() AND c.finalized_at IS NULL
          AND NOT EXISTS (SELECT FROM public.market_referral_exclusions e WHERE e.campaign = c.code AND e.account = u.id)) AS "closesAt"
    FROM neon_auth."user" u LEFT JOIN public.market_verification_reminders r ON r.user_id = u.id
    LEFT JOIN public.market_verification_reminder_status v ON v.user_id = u.id
    WHERE u.id = ${id}::uuid
  ` as { name: string; email: string; verified: boolean; blocked: boolean; sentAt: string | null; cooldown: boolean; locked: boolean; reminder: unknown; closesAt: string | null }[];
  if (!account) return fail('Account niet gevonden.', 404);
  if (account.verified) return fail('Dit e-mailadres is al bevestigd.', 409);
  if (account.blocked) return fail('Dit account is geblokkeerd.', 409);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account.email) || account.email.length > 254)
    return fail('Dit account heeft geen geldig e-mailadres.', 409);

  const { email } = account;
  const message = reminderMessage(account.name, account.closesAt);
  const contentKey = createHash('sha256').update(JSON.stringify([email, message])).digest('hex');
  const configured = sukufeniMailConfigured();
  if (confirmation === undefined)
    return reply({ email, subject: message.subject, text: message.text, contentKey,
      sentAt: account.sentAt, canSend: configured && !account.cooldown && !account.locked, reminder: account.reminder });
  if (confirmation !== contentKey) return fail('Het bericht of e-mailadres is gewijzigd. Open de herinnering opnieuw.', 409);
  if (!configured) return fail('E-mail verzenden is hier niet beschikbaar.', 503);
  if (account.cooldown) return fail('Er is in de afgelopen 24 uur al een herinnering verstuurd.', 429);

  const [attempt] = await sql`
    INSERT INTO public.market_verification_reminders AS r
      (user_id, attempt_id, content_key, attempt_started_at, locked_until)
    SELECT id, gen_random_uuid(), ${contentKey}, now(), now() + interval '30 seconds'
    FROM neon_auth."user"
    WHERE id = ${id}::uuid AND email = ${email} AND NOT "emailVerified"
      AND NOT coalesce(banned AND ("banExpires" IS NULL OR "banExpires" > now()), false)
    ON CONFLICT (user_id) DO UPDATE SET
      (attempt_id, attempt_started_at) = (
        SELECT CASE WHEN reuse THEN r.attempt_id ELSE excluded.attempt_id END,
               CASE WHEN reuse THEN r.attempt_started_at ELSE excluded.attempt_started_at END
        FROM (SELECT r.content_key = excluded.content_key AND r.attempt_started_at > now() - interval '23 hours'
          AND (r.sent_at IS NULL OR r.sent_at < r.attempt_started_at) AS reuse) prior
      ), content_key = excluded.content_key, locked_until = excluded.locked_until, send_status = NULL
    WHERE r.locked_until <= now() AND (r.sent_at IS NULL OR r.sent_at <= now() - interval '24 hours')
    RETURNING attempt_id
  `;
  if (!attempt) return fail('De accountstatus is gewijzigd of er loopt al een verzendpoging. Open de herinnering opnieuw.', 409);
  const result = await sendSukuFeniMail(email, message, 'sukufeni-verification-reminder/' + attempt.attempt_id);
  if (!result.accepted) {
    await sql`UPDATE public.market_verification_reminders SET send_status = ${result.uncertain ? 'uncertain' : 'failed'}
      WHERE user_id = ${id}::uuid AND attempt_id = ${attempt.attempt_id}::uuid`;
    return fail(result.uncertain ? 'De verzending is nog niet bevestigd. Wacht 30 seconden en probeer opnieuw.'
      : 'De maildienst heeft de verzending geweigerd. Probeer het later opnieuw.', 502);
  }
  const [sent] = await sql`UPDATE public.market_verification_reminders SET sent_at = now(), send_status = NULL, provider_id = ${result.providerId ?? null}
    WHERE user_id = ${id}::uuid AND attempt_id = ${attempt.attempt_id}::uuid RETURNING sent_at::text AS "sentAt"`;
  return reply({ sentAt: sent?.sentAt ?? new Date().toISOString() });
}
