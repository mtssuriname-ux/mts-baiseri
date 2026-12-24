ALTER TABLE public.market_verification_reminders
  ADD COLUMN send_status text CHECK (send_status IN ('failed', 'uncertain')),
  ADD COLUMN provider_id text;

CREATE VIEW public.market_verification_reminder_status WITH (security_invoker = true) AS
SELECT r.user_id, r.provider_id, jsonb_build_object(
  'state', CASE
    WHEN r.sent_at >= r.attempt_started_at THEN 'sent'
    WHEN r.send_status IS NOT NULL THEN r.send_status
    WHEN r.locked_until > now() THEN 'sending'
    ELSE 'uncertain' END,
  'sentAt', r.sent_at,
  'attemptAt', r.locked_until - interval '30 seconds',
  'availableAt', greatest(r.locked_until, r.sent_at + interval '24 hours'),
  'codeRequestedAt', CASE WHEN v.sent_at >= r.sent_at AND v.challenge IS NOT NULL THEN v.sent_at END
) AS reminder
FROM public.market_verification_reminders r
LEFT JOIN public.market_verification v ON v.owner_id = r.user_id::text AND v.channel = 'email';

ALTER TABLE public.push_queue
  ADD COLUMN outcome text CHECK (outcome IN ('accepted', 'skipped'));
CREATE INDEX push_queue_owner_recent_idx ON public.push_queue (owner_id, created_at DESC, id DESC);
