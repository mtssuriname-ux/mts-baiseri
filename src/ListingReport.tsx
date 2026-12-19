import { say } from './Feni';
import { useState } from 'react';
import { Flag } from 'lucide-react';
import { call, errorText, post } from './client';

export function ListingReport({ listingId, userId, onSignIn }: {
  listingId: string; userId?: string; onSignIn?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (sent) return <p role="status">Je melding is ontvangen.</p>;
  if (!open) return <button type="button" className="text-button" onClick={() => userId ? setOpen(true) : onSignIn?.()}>
    <Flag aria-hidden /> Meld advertentie
  </button>;

  return <form data-guide="report" className="offer-form" onSubmit={async event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await call('report-listing', post({ id: listingId, reason: fields.get('reason'), details: fields.get('details') }));
      setSent(true);
      say('Bedankt! Je melding is ontvangen.');
    } catch (error) {
      say("Dat is niet gelukt. Bekijk de melding op deze pagina.", "oops");
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }}>
    <label>Waarom meld je deze advertentie?
      <select name="reason" defaultValue="" disabled={busy} required>
        <option value="">Kies een reden</option>
        <option value="fraude">Mogelijke oplichting</option>
        <option value="verboden">Verboden artikel</option>
        <option value="misleidend">Misleidende informatie</option>
        <option value="anders">Andere reden</option>
      </select>
    </label>
    <label>Toelichting (optioneel)<textarea name="details" rows={2} maxLength={500} disabled={busy} /></label>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="offer-actions">
      <button className="primary" disabled={busy}>Verstuur melding</button>
      <button className="secondary" type="button" disabled={busy} onClick={() => setOpen(false)}>Annuleren</button>
    </div>
  </form>;
}
