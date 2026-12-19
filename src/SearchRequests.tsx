import { say } from './Feni';
import { useEffect, useState } from 'react';
import { call, errorText, post } from './client';

type Scope = { q: string; district: string; category: string };
export type SearchRequest = {
  id: string;
  query: string;
  district: string;
  category: string;
  expires_at: string;
  show_first_name: boolean;
  status: 'active' | 'expired' | 'fulfilled' | 'cancelled';
};

const labels = { active: 'Actief', expired: 'Verlopen', fulfilled: 'Gevonden', cancelled: 'Gesloten' };
const date = new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium', timeZone: 'America/Paramaribo' });

function scopeLabel(district: string, category: string) {
  return [category || 'Alle categorieën', district || 'Alle districten'].join(' · ');
}

export function RequestOffer({ scope, userId, signIn, onSaved }: {
  scope: Scope; userId?: string; signIn?: () => void; onSaved: (request: SearchRequest) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [showFirstName,setShowFirstName] = useState(false);
  async function save() {
    if (!userId) {
      signIn?.();
      return;
    }
    setError('');
    setBusy(true);
    try {
      onSaved(await call<SearchRequest>('search-requests', post({
        operation: 'create', showFirstName, query: scope.q, district: scope.district, category: scope.category,
      })));
      say("Zoekvraag bewaard! Ik laat je weten als er een match is.");
    } catch (error) {
      say("Dat is niet gelukt. Bekijk de melding op deze pagina.", "oops");
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <div className="request-offer">
    <p>Je zoekvraag is 30 dagen openbaar bij Verkoopkansen. Laat je naam, adres en contactgegevens weg. Bekijk matches bij Berichten.</p>
    <p><strong>{scope.q}</strong><br />{scopeLabel(scope.district, scope.category)}</p>
    <label className="checkbox"><input type="checkbox" checked={showFirstName} disabled={busy}
      onChange={e=>setShowFirstName(e.target.checked)}/> Toon mijn gebruikersnaam aan ingelogde gebruikers</label>
    <button className="secondary" disabled={busy} onClick={() => void save()}>{busy ? 'Opslaan…' : 'Laat het me weten'}</button>
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}

export function RequestConfirmation({ request, openRequests }: {
  request: SearchRequest; openRequests: () => void;
}) {
  return <div className="success request-confirmation">
    <p role="status">
      {request.status === 'expired' ? 'Je hebt deze zoekvraag al. Verleng ze bij Mijn zoekvragen.' : 'Zoekvraag opgeslagen.'}
      <br /><strong>{request.query}</strong><br />{scopeLabel(request.district, request.category)}
    </p>
    <button className="secondary" onClick={openRequests}>Mijn zoekvragen</button>
  </div>;
}

export function MySearchRequests({ onSearch }: { onSearch: () => void }) {
  const [requests, setRequests] = useState<SearchRequest[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    call<SearchRequest[]>('search-requests', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setRequests(result); })
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [attempt]);

  async function update(id: string, operation: 'extend' | 'fulfilled' | 'cancelled' | 'visibility', showFirstName?: boolean) {
    setBusy(true);
    setError('');
    try {
      const changed = await call<SearchRequest>('search-requests', post({ id, operation, showFirstName }));
      setRequests(current => current?.map(entry => entry.id === id ? changed : entry));
      if (operation === 'fulfilled') say('Gevonden! 🎉 Fijn dat je hebt gevonden wat je zocht.', 'win');
      else if (operation === 'visibility') say(changed.show_first_name ? 'Ingelogde gebruikers zien je gebruikersnaam bij deze zoekvraag.' : 'Je gebruikersnaam is verborgen bij deze zoekvraag.');
      else say(operation === 'extend' ? 'Zoekvraag verlengd.' : 'Zoekvraag afgesloten.');
    } catch (error) {
      say("Dat is niet gelukt. Bekijk de melding op deze pagina.", "oops");
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <h1>Mijn zoekvragen</h1>
    <p>Passende advertenties verschijnen bij Berichten → Passende advertenties.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {!requests && !error && <p role="status">Zoekvragen laden…</p>}
    {!requests && error && <button className="secondary" onClick={() => { setError(''); setAttempt(attempt + 1); }}>Probeer opnieuw</button>}
    {requests?.length === 0 && <><p>Je hebt nog geen zoekvragen.</p><button className="secondary" onClick={onSearch}>Zoek advertenties</button></>}
    {!!requests?.length && <ul className="listing-list">{requests.map(entry => <li key={entry.id} className="empty request-entry">
      <p className="request-by">{entry.status==='active'?'Jij zoekt':'Je zocht'}</p>
      <h2>{entry.query}</h2>
      <p>{scopeLabel(entry.district, entry.category)}</p>
      <p>{labels[entry.status]}{entry.status === 'active' && ' tot ' + date.format(new Date(entry.expires_at))}</p>
      {(entry.status==='active'||entry.status==='expired') && <label className="checkbox">
        <input type="checkbox" checked={entry.show_first_name} disabled={busy}
          onChange={e=>void update(entry.id,'visibility',e.target.checked)}/> Toon mijn gebruikersnaam aan ingelogde gebruikers
      </label>}
      {entry.status === 'expired' && <>
        <p>Zoek je dit nog?</p>
        <button className="primary" disabled={busy} onClick={() => void update(entry.id, 'extend')}>Verleng met 30 dagen</button>
      </>}
      {(entry.status === 'active' || entry.status === 'expired') && <div className="listing-actions">
        <button className="secondary" disabled={busy} onClick={() => void update(entry.id, 'fulfilled')}>Ik heb het gevonden</button>
        <button className="text-button centered" disabled={busy} onClick={() => void update(entry.id, 'cancelled')}>Sluit zoekvraag</button>
      </div>}
    </li>)}</ul>}
  </section>;
}
