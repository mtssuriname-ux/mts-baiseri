import { StrictMode, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, Bell, CheckCircle2, Home, Search, Tag, Tags, UserRound } from 'lucide-react';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import { categories, districts, listingStatusLabels, type Listing, type ListingStatus } from './catalog';
import { call, endpoint, errorText, post } from './client';
import { Options, Seller } from './Seller';
import { MySearchRequests, RequestConfirmation, RequestOffer, type SearchRequest } from './SearchRequests';
import { Notifications } from './Notifications';
import './style.css';

type User = { id: string; name: string; email: string };
type Page = 'home' | 'search' | 'notifications' | 'profile' | 'sell' | 'mine' | 'saved' | 'requests';
const tabs = [
  { page: 'home', label: 'Home', Icon: Home },
  { page: 'search', label: 'Zoeken', Icon: Search },
  { page: 'notifications', label: 'Meldingen', Icon: Bell },
  { page: 'profile', label: 'Profiel', Icon: UserRound },
] as const;

function Account({ onUser, onBack, returnLabel = 'Terug naar je advertentie' }: { onUser: (user: User) => void; onBack?: () => void; returnLabel?: string }) {
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const details = { email: String(form.get('email')).trim(), password: String(form.get('password')) };
    try {
      if (register) await call('register', post({ ...details, name: String(form.get('name')).trim() }));
      else await call('login', post(details));
      const { user } = await call<{ user: User | null }>('session');
      if (user) onUser(user);
      else if (register) {
        setRegister(false);
        setMessage('Account aangemaakt. Controleer zo nodig je e-mail en log daarna in.');
      } else setError('Je sessie is niet gestart. Probeer opnieuw.');
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  return <section>
    {onBack && <button className="text-button back" type="button" onClick={onBack}><ArrowLeft aria-hidden /> {returnLabel}</button>}
    <h1>{register ? 'Maak een account' : 'Inloggen'}</h1>
    <form onSubmit={submit}>
      {register && <label>Naam<input name="name" autoComplete="name" required maxLength={80} /></label>}
      <label>E-mailadres<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
      <label>Wachtwoord<input name="password" type="password" required minLength={8} maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} /></label>
      {message && <p role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Even wachten…' : register ? 'Maak mijn account' : 'Log in'}</button>
      <button className="text-button centered" type="button" disabled={busy} onClick={() => { setRegister(!register); setError(''); setMessage(''); }}>
        {register ? 'Ik heb al een account' : 'Maak een account'}
      </button>
    </form>
  </section>;
}

function ListingActions({ listing, onEdit, onChange }: {
  listing: Listing; onEdit: () => void; onChange: (status: ListingStatus) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function change(status: ListingStatus) {
    setBusy(true);
    setError('');
    try {
      await call('status', post({ id: listing.id, status }));
      setConfirm(false);
      onChange(status);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <div className="listing-actions">
    <p>Status · {listingStatusLabels[listing.status]}</p>
    {confirm ? <div className="empty">
      <p>Wil je deze advertentie verwijderen? Ze verdwijnt uit je advertenties en uit de zoekresultaten.</p>
      <button className="secondary" disabled={busy} onClick={() => void change('removed')}>Ja, verwijder advertentie</button>
      <button className="text-button centered" autoFocus disabled={busy} onClick={() => setConfirm(false)}>Annuleren</button>
    </div> : <>
      <button className="primary" disabled={busy} onClick={onEdit}>Advertentie bewerken</button>
      <button className="secondary" disabled={busy} onClick={() => void change(listing.status === 'active' ? 'paused' : 'active')}>
        {listing.status === 'active' ? 'Pauzeren' : 'Opnieuw activeren'}
      </button>
      {listing.status !== 'sold' && <button className="secondary" disabled={busy} onClick={() => void change('sold')}>Markeer als verkocht</button>}
      <button className="text-button centered" disabled={busy} onClick={() => setConfirm(true)}>Advertentie verwijderen</button>
    </>}
    {busy && <p role="status">Even wachten…</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}

type SavedKind = 'listing' | 'seller';
type SavedState = Record<SavedKind, boolean> & { own: boolean };
type SavedCollection = Record<'listings' | 'sellers', { id: string; title: string | null }[]>;

function SaveActions({ id, onSignIn }: { id: string; onSignIn?: () => void }) {
  const [state, setState] = useState<SavedState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (onSignIn) return;
    const controller = new AbortController();
    call<SavedState>('saved-state', { signal: controller.signal }, { id })
      .then(setState)
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [id, onSignIn, attempt]);

  async function toggle(kind: SavedKind) {
    if (!state) return;
    setError('');
    setBusy(true);
    try {
      const result = await call<{ saved: boolean }>('saved', post({ id, kind, saved: !state[kind] }));
      setState({ ...state, [kind]: result.saved });
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  if (onSignIn) return <button className="secondary" onClick={onSignIn}>Log in om op te slaan</button>;
  if (state?.own) return null;
  return <div className="listing-actions">
    {state && <>
      <button className="secondary" disabled={busy} aria-pressed={state.listing} onClick={() => void toggle('listing')}>
        {state.listing ? 'Advertentie opgeslagen' : 'Advertentie opslaan'}
      </button>
      <button className="secondary" disabled={busy} aria-pressed={state.seller} onClick={() => void toggle('seller')}>
        {state.seller ? 'Verkoper opgeslagen' : 'Verkoper opslaan'}
      </button>
    </>}
    {error && <p className="error" role="alert">{error}</p>}
    {!state && error && <button className="secondary" onClick={() => { setError(''); setAttempt(attempt + 1); }}>Probeer opnieuw</button>}
  </div>;
}

function SavedListings({ userId }: { userId: string }) {
  const [kind, setKind] = useState<SavedKind>('listing');
  const [collection, setCollection] = useState<SavedCollection>();
  const [selected, setSelected] = useState<{ id: string; kind: SavedKind }>();
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (selected) return;
    const controller = new AbortController();
    call<SavedCollection>('saved', { signal: controller.signal })
      .then(setCollection)
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [selected, attempt]);

  async function remove(id: string) {
    setRemoving(true);
    setError('');
    try {
      await call('saved', post({ id, kind, saved: false }));
      const group = kind === 'listing' ? 'listings' : 'sellers';
      setCollection(current => current && { ...current, [group]: current[group].filter(entry => entry.id !== id) });
    } catch (error) {
      setError(errorText(error));
    } finally {
      setRemoving(false);
    }
  }

  if (selected) return <>
    <button className="text-button back" onClick={() => { setCollection(undefined); setSelected(undefined); }}>
      <ArrowLeft aria-hidden /> Terug naar opgeslagen
    </button>
    <Listings userId={userId} savedSelection={selected} />
  </>;
  const entries = collection?.[kind === 'listing' ? 'listings' : 'sellers'];
  return <section>
    <h1>Opgeslagen</h1>
    <div className="segments" aria-label="Opgeslagen bekijken">
      <button disabled={removing} aria-pressed={kind === 'listing'} onClick={() => setKind('listing')}>Advertenties</button>
      <button disabled={removing} aria-pressed={kind === 'seller'} onClick={() => setKind('seller')}>Verkopers</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {!collection && error && <button className="secondary" onClick={() => { setError(''); setAttempt(attempt + 1); }}>Probeer opnieuw</button>}
    {!collection && !error && <p role="status">Opgeslagen items laden…</p>}
    {entries?.length === 0 && <p>Je hebt nog geen {kind === 'listing' ? 'advertenties' : 'verkopers'} opgeslagen.</p>}
    {!!entries?.length && <ul className="listing-list">{entries.map(({ id, title }) => <li key={id} className="saved-entry">
      {kind === 'seller' || title ?
        <button className="secondary" disabled={removing} onClick={() => { setError(''); setSelected({ id, kind }); window.scrollTo(0, 0); }}>
          {kind === 'seller' ? (title ? 'Verkoper van ' + title : 'Opgeslagen verkoper') : title}
        </button> : <p>Advertentie niet beschikbaar</p>}
      <button className="text-button centered" disabled={removing} onClick={() => void remove(id)}>Uit opgeslagen halen</button>
    </li>)}</ul>}
  </section>;
}

function Listings({ mine = false, userId, onSignIn, savedSelection, openRequests }: {
  mine?: boolean; userId?: string; onSignIn?: () => void; savedSelection?: { id: string; kind: SavedKind }; openRequests?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [district, setDistrict] = useState('');
  const [category, setCategory] = useState('');
  const [params, setParams] = useState({ q: '', district: '', category: '' });
  const [savedRequest, setSavedRequest] = useState<SearchRequest>();
  const [items, setItems] = useState<Listing[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<Listing | null>(null);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');
  const listHeading = useRef<HTMLHeadingElement>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const selectedCard = useRef<HTMLButtonElement>(null);
  const returnCard = useRef<string | null>(null);

  useEffect(() => {
    if (open && !editing) detailHeading.current?.focus();
    else if (!open && returnCard.current) (selectedCard.current ?? listHeading.current)?.focus();
  }, [open, editing]);

  function openListing(item: Listing) {
    setNotice('');
    returnCard.current = item.id;
    setOpen(item);
  }
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const source = savedSelection?.kind === 'listing'
      ? call<Listing>('listing', options, { id: savedSelection.id }).then(item => [item])
      : savedSelection
        ? call<Listing[]>('saved-seller', options, { id: savedSelection.id })
        : call<Listing[]>(mine ? 'mine' : 'browse', options, params);
    source.then(result => {
      if (controller.signal.aborted) return;
      setItems(result);
      if (savedSelection?.kind === 'listing') setOpen(result[0]);
    }).catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
    return () => controller.abort();
  }, [mine, params, savedSelection]);

  function search() {
    setError('');
    setItems(null);
    setSavedRequest(undefined);
    setParams({ q: query.trim().replace(/\s+/g, ' '), district, category });
  }

  function broadenSearch() {
    setError('');
    setItems(null);
    setQuery(params.q);
    setCategory(params.category);
    setDistrict('');
    setParams({ ...params, district: '' });
  }
  const price = (value: string) => 'SRD ' + Number(value).toLocaleString('nl-NL');
  function changed(status: ListingStatus) {
    if (!open) return;
    if (status === 'removed') {
      setItems(current => current?.filter(item => item.id !== open.id) ?? null);
      setOpen(null);
      setNotice('Advertentie verwijderd.');
    } else {
      const updated = { ...open, status };
      setItems(current => current?.map(item => item.id === open.id ? updated : item) ?? null);
      setOpen(updated);
      setNotice('Status bijgewerkt.');
    }
  }

  if (open && editing) return <Seller listing={open} userId={userId} signIn={() => {}}
    onBack={() => setEditing(false)} onPublished={() => {
      setEditing(false);
      setOpen(null);
      setNotice('Wijzigingen opgeslagen.');
      search();
    }} />;
  if (open) return <section className="screen-enter listing-detail">
    {savedSelection?.kind !== 'listing' && <button className="text-button back" onClick={() => setOpen(null)}><ArrowLeft aria-hidden /> Terug naar advertenties</button>}
    <h1 tabIndex={-1} ref={detailHeading}>{open.title}</h1>
    <img className="listing-image" src={endpoint('photo', { id: open.id })} alt={open.title} />
    <h2>{price(open.price)}{open.negotiable && ' · Bespreekbaar'}</h2>
    <dl><dt>Categorie</dt><dd>{[open.category, open.subcategory].filter(Boolean).join(' · ')}</dd><dt>Conditie</dt><dd>{open.condition}</dd><dt>District</dt><dd>{open.district}</dd><dt>Betaalmethode</dt><dd>{open.payment}</dd></dl>
    {open.description && <section><h2>Extra details</h2><p className="listing-description">{open.description}</p></section>}
    {!mine && <SaveActions key={open.id} id={open.id} onSignIn={userId ? undefined : onSignIn} />}
    {notice && <p role="status">{notice}</p>}
    {mine && <ListingActions listing={open} onEdit={() => {
      setEditing(true);
      window.scrollTo(0, 0);
    }} onChange={changed} />}
  </section>;
  return <section>
    <h1 tabIndex={-1} ref={listHeading}>{mine ? 'Mijn advertenties' : savedSelection?.kind === 'listing' ? 'Advertentie' : savedSelection ? 'Advertenties van deze verkoper' : 'Zoeken'}</h1>
    {notice && <p role="status">{notice}</p>}
    {savedRequest && openRequests && <RequestConfirmation request={savedRequest} openRequests={openRequests} />}
    {!mine && !savedSelection && <form onSubmit={event => { event.preventDefault(); search(); }}>
      <label>Wat zoek je?<input type="search" value={query} maxLength={100} placeholder="Bijvoorbeeld een fiets" onChange={event => setQuery(event.target.value)} /></label>
      <label>Categorie<select value={category} onChange={event => setCategory(event.target.value)}><Options choices={Object.keys(categories)} empty="Alle categorieën" /></select></label>
      <label>District<select value={district} onChange={event => setDistrict(event.target.value)}><Options choices={districts} empty="Alle districten" /></select></label>
      <button className="primary"><Search aria-hidden /> Zoek advertenties</button>
    </form>}
    {error ? <><p className="error" role="alert">{error}</p><button className="secondary" onClick={() => search()}>Probeer opnieuw</button></> :
      items === null ? <div>
        <p role="status">Advertenties laden…</p>
        <div className="listing-list" aria-hidden="true">
          {[0, 1, 2].map(row => <div className="listing listing-skeleton" key={row}>
            <span className="skeleton-photo" /><span className="skeleton-lines"><i /><i /><i /></span>
          </div>)}
        </div>
      </div> :
      !items.length ? <div className="empty">
        <p role="status">{mine ? 'Je hebt nog geen advertenties geplaatst.' : 'Geen advertenties gevonden.'}</p>
        {openRequests && params.q && (!savedRequest || savedRequest.district !== params.district) &&
          <RequestOffer key={JSON.stringify(params)} scope={params} userId={userId} signIn={onSignIn} onSaved={setSavedRequest} />}
        {params.district && <button className="text-button" onClick={broadenSearch}>Zoek in alle districten</button>}
      </div> : <ul className="listing-list results-enter">{items.map(item => <li key={item.id}>
        <button className="listing" ref={returnCard.current === item.id ? selectedCard : undefined} onClick={() => openListing(item)}>
          <img src={endpoint('photo', { id: item.id })} alt="" loading="lazy" />
          <span><strong>{item.title}</strong><b>{price(item.price)}</b><span>{item.district} · {item.condition}{mine && ` · ${listingStatusLabels[item.status]}`}</span></span>
        </button>
      </li>)}</ul>}
  </section>;
}

function App() {
  const [page, setPage] = useState<Page>('home');
  const [user, setUser] = useState<User>();
  const [loaded, setLoaded] = useState(false);
  const [authDialog, setAuthDialog] = useState(false);
  const [matchListing, setMatchListing] = useState<{ id: string; kind: 'listing' }>();
  const [opportunities, setOpportunities] = useState(false);
  const [published, setPublished] = useState(false);
  const [sessionError, setSessionError] = useState('');
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    call<{ user: User | null }>('session', { signal: controller.signal })
      .then(({ user }) => { if (!controller.signal.aborted) setUser(user ?? undefined); })
      .catch(error => { if (!controller.signal.aborted) setSessionError(errorText(error)); })
      .finally(() => { if (!controller.signal.aborted) setLoaded(true); });
    return () => controller.abort();
  }, []);

  function go(next: Page) {
    setPage(next);
    setMatchListing(undefined);
    setAuthDialog(false);
    setPublished(false);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => main.current?.focus());
  }

  function openAlerts(showOpportunities: boolean) {
    setOpportunities(showOpportunities);
    go('notifications');
  }

  async function logout() {
    setSessionError('');
    try {
      await call('logout', post({}));
      setUser(undefined);
    } catch (error) {
      setSessionError(errorText(error));
    }
  }

  const active = page === 'mine' || page === 'saved' || page === 'requests' ? 'profile' : page === 'sell' ? 'home' : page;
  return <>
    <a className="skip" href="#inhoud">Direct naar inhoud</a>
    <header className="brand"><button type="button" onClick={() => go('home')} aria-label="BaiSeri home"><span className="mark" aria-hidden><Tag className="rear" /><Tag className="front" /></span> BaiSeri</button></header>
    <main ref={main} id="inhoud" tabIndex={-1}>
      <div className="screen-enter" key={page}>
        {page === 'home' && <section>
          <h1>Wat wil je doen?</h1>
          <button className="home-action buy" onClick={() => go('search')}><Search aria-hidden /><span><strong>Ik zoek iets</strong><small>Vind wat je nodig hebt</small></span></button>
          <button className="home-action sell" onClick={() => go('sell')}><Tag aria-hidden /><span><strong>Ik wil verkopen</strong><small>Plaats een advertentie</small></span></button>
          <button className="opportunities" onClick={() => openAlerts(true)}><Tags aria-hidden /><span><strong>Verkoopkansen</strong><span>Bekijk zoekvragen</span></span></button>
        </section>}
        {page === 'search' && <>
          <div hidden={authDialog}><Listings userId={user?.id} openRequests={() => go('requests')}
            onSignIn={() => { setAuthDialog(true); window.scrollTo(0, 0); requestAnimationFrame(() => main.current?.focus()); }} /></div>
          {authDialog && <Account returnLabel="Terug naar zoeken" onBack={() => setAuthDialog(false)}
            onUser={next => { setUser(next); setAuthDialog(false); }} />}
        </>}
        {page === 'requests' && user && <MySearchRequests onSearch={() => go('search')} />}
        {page === 'saved' && user && <SavedListings userId={user.id} />}
        {page === 'mine' && <>{published && <p className="success" role="status"><CheckCircle2 aria-hidden /> Advertentie geplaatst</p>}<Listings mine userId={user?.id} /></>}
        {page === 'sell' && <><div hidden={authDialog}><Seller userId={user?.id} signIn={() => { setAuthDialog(true); window.scrollTo(0, 0); requestAnimationFrame(() => main.current?.focus()); }} onBack={() => go('home')} onPublished={() => { go('mine'); setPublished(true); }} /></div>
          {authDialog && <Account onBack={() => setAuthDialog(false)} onUser={next => { setUser(next); setAuthDialog(false); }} />}</>}
        {page === 'notifications' && matchListing && <>
          <button className="text-button back" onClick={() => { setMatchListing(undefined); window.scrollTo(0, 0); }}>
            <ArrowLeft aria-hidden /> Terug naar meldingen
          </button>
          <Listings userId={user?.id} savedSelection={matchListing} />
        </>}
        {page === 'notifications' && !matchListing && <section>
          <h1>Meldingen</h1>
          <div className="segments" aria-label="Meldingen bekijken">
            <button aria-pressed={!opportunities} onClick={() => setOpportunities(false)}>Voor jou</button>
            <button aria-pressed={opportunities} onClick={() => setOpportunities(true)}>Verkoopkansen</button>
          </div>
          {opportunities ? <p className="empty">Verkoopkansen voor zoekvragen volgen binnenkort.</p> :
            <Notifications userId={user?.id} signIn={() => go('profile')} openListing={id => {
              setMatchListing({ id, kind: 'listing' });
              window.scrollTo(0, 0);
            }} />}
        </section>}
        {page === 'profile' && <>{sessionError && <p role="alert" className="error">{sessionError}</p>}
          {!loaded ? <p role="status">Profiel laden…</p> : user ? <section><h1>Profiel</h1><p>{user.name}</p><button className="primary" onClick={() => go('mine')}>Mijn advertenties</button><button className="secondary" onClick={() => go('saved')}>Opgeslagen</button><button className="secondary" onClick={() => go('requests')}>Mijn zoekvragen</button><button className="text-button centered" onClick={logout}>Uitloggen</button></section> :
            <Account onUser={next => { setUser(next); setSessionError(''); }} />}
        </>}
      </div>
    </main>
    <nav className="bottom" aria-label="Hoofdnavigatie"><div className="tab-track" style={{ '--active-tab': tabs.findIndex(tab => tab.page === active) } as CSSProperties}>{tabs.map(({ page, label, Icon }) => <button key={page} type="button" aria-current={active === page ? 'page' : undefined} onClick={() => page === 'notifications' ? openAlerts(false) : go(page)}>
      <span className="tab-icon"><Icon aria-hidden /></span><span>{label}</span>
    </button>)}</div></nav>
  </>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
