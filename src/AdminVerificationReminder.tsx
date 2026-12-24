import { Mail, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { call, errorText, post } from './client';
import { Guide } from './Guide';
import { notificationDate, ReminderSummary, type ReminderStatus } from './AdminNotificationStatus';

type Preview = { email: string; subject: string; text: string; contentKey: string; sentAt: string | null; canSend: boolean; reminder?: ReminderStatus | null };

export function VerificationReminderButton({ id, name, reminder, onUpdate }: {
  id: string; name: string; reminder?: ReminderStatus | null; onUpdate: () => void;
}) {
  const [open, setOpen] = useState(false);
  const label = reminder && Date.parse(reminder.availableAt) > Date.now()
    ? 'Herinnering bekijken' : reminder?.sentAt ? 'Opnieuw herinneren' : 'Herinnering sturen';
  return <>
    <button type="button" className="secondary admin-reminder-open" aria-haspopup="dialog"
      aria-label={label + ' voor ' + name} onClick={() => setOpen(true)}>
      <Mail size={17} aria-hidden /> {label}
    </button>
    {open && createPortal(<ReminderDialog id={id} onUpdate={onUpdate} close={() => setOpen(false)} />, document.body)}
  </>;
}

function ReminderDialog({ id, close, onUpdate }: { id: string; close: () => void; onUpdate: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
    const controller = new AbortController();
    call<Preview>('admin-dashboard', { signal: controller.signal }, { section: 'verification-reminder', id })
      .then(data => { if (!controller.signal.aborted) setPreview(data); })
      .catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  }, [id]);

  async function send() {
    if (!preview?.canSend || busy) return;
    setError('');
    setBusy(true);
    try {
      const result = await call<{ sentAt: string }>('admin-dashboard',
        post({ action: 'send-verification-reminder', id, contentKey: preview.contentKey }));
      setSent(true);
      const availableAt = new Date(Date.parse(result.sentAt) + 24*60*60*1000).toISOString();
      setPreview({ ...preview, sentAt: result.sentAt, canSend: false, reminder: {
        state: 'sent', sentAt: result.sentAt, attemptAt: result.sentAt, availableAt, codeRequestedAt: null,
      } });
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); onUpdate(); }
  }

  return <dialog ref={ref} className="storefront-category-sheet admin-reminder-sheet" data-guide="admin-reminder"
    aria-labelledby={title} onClose={event => { if (event.target === event.currentTarget) close(); }}
    onCancel={event => { if (busy) event.preventDefault(); }}>
    <div className="storefront-category-header">
      <h2 id={title}>E-mailherinnering</h2>
      <Guide screen="admin-reminder" />
      <button type="button" className="secondary storefront-category-close" aria-label="Sluit herinnering"
        disabled={busy} onClick={() => ref.current?.close()}><X aria-hidden /></button>
    </div>
    {!preview && !error && <p role="status">Voorbeeld laden…</p>}
    {preview && <>
      <dl className="admin-reminder-address">
        <dt>Aan</dt><dd>{preview.email}</dd>
        <dt>Onderwerp</dt><dd>{preview.subject}</dd>
      </dl>
      <div className="admin-reminder-text">{preview.text}</div>
      {preview.reminder && <ReminderSummary reminder={preview.reminder} />}
      {sent && preview.sentAt && <p role="status">Herinnering aangeboden aan de maildienst op {notificationDate(preview.sentAt)}.</p>}
      {preview.canSend ? <button type="button" className="primary admin-reminder-send" onClick={() => void send()} disabled={busy}>
        {busy ? 'Bezig met versturen…' : 'Verstuur herinnering'}
      </button> : !preview.reminder && <p>E-mail verzenden is hier niet beschikbaar.</p>}
    </>}
    {error && <p role="alert" className="error">{error}</p>}
  </dialog>;
}
