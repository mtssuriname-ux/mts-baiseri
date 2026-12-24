import type { NeonQueryFunction } from '@neondatabase/serverless';
import { reminderMailEvent } from './sukufeni-mail.js';

export async function accountNotificationStatus(sql: NeonQueryFunction<false, false>, id: string) {
  const [account] = await sql`
    SELECT u."emailVerified" AS verified, r.reminder, r.provider_id
    FROM neon_auth."user" u LEFT JOIN public.market_verification_reminder_status r ON r.user_id = u.id
    WHERE u.id = ${id}::uuid
  `;
  if (!account) return null;
  const [mailEvent, push] = await Promise.all([
    reminderMailEvent(account.provider_id),
    sql`
      SELECT q.id, q.kind, q.created_at AS "createdAt", q.delivered_at AS "acceptedAt",
        CASE WHEN q.endpoint LIKE 'fcm:%' THEN 'Android' ELSE 'Web' END AS channel,
        CASE WHEN q.outcome = 'skipped' THEN 'skipped'
          WHEN q.outcome = 'accepted' THEN 'accepted'
          WHEN q.delivered_at IS NOT NULL THEN 'processed'
          WHEN q.attempts >= 4 THEN 'stopped'
          WHEN q.created_at <= now() - interval '2 days' THEN 'expired'
          ELSE 'pending' END AS state,
        CASE WHEN q.kind = 'match' AND n.id IS NOT NULL THEN n.read_at IS NOT NULL
          WHEN q.kind = 'chat' AND m.id IS NOT NULL THEN m.read_at IS NOT NULL
          WHEN q.kind = 'registration' AND r.user_id IS NOT NULL THEN EXISTS (
            SELECT FROM public.market_admin_registration_reads seen
            WHERE seen.registration_id = r.user_id AND seen.admin_id = ${id}::uuid)
          ELSE NULL END AS read
      FROM public.push_queue q
      LEFT JOIN public.search_match_notifications n ON q.kind = 'match' AND q.source_id = n.id
      LEFT JOIN public.listing_messages m ON q.kind = 'chat' AND q.source_id = m.id
      LEFT JOIN public.market_admin_registrations r ON q.kind = 'registration' AND q.source_id = r.user_id
      WHERE q.owner_id = ${id} AND q.created_at > now() - interval '14 days'
      ORDER BY q.created_at DESC, q.id DESC LIMIT 12
    `,
  ]);
  return { verified: account.verified, reminder: account.reminder, mailEvent, push };
}
