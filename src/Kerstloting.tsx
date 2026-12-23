import { ArrowLeft, ChevronRight, Gift, Play, Share2, Ticket } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Guide } from './Guide';
import { call, endpoint, errorText, post } from './client';
import { rafflePath, rafflePrizes, type RaffleAdminView, type RaffleCommand, type RafflePosition, type RaffleView } from './raffle';
import './kerstloting.css';

const poster = '/promo/kerst/poster-v3.jpg';
const video = '/promo/kerst/SukuFeni-Kerstloting-v3.mp4';

export function RaffleBanner({ open,status }: { status:RaffleView['status']; open: (event: React.MouseEvent<HTMLAnchorElement>) => void }) {
  return <a href={rafflePath} className="raffle-banner" onClick={open}>
    <Gift aria-hidden /><span>{status==='open' ? <><strong>Win SRD 500</strong><small>Doe mee t/m 31 december</small></>
      : <><strong>Kerstloting</strong><small>{status==='published'?'Bekijk de uitslag':'Bekijk je lotenstand'}</small></>}</span><ChevronRight aria-hidden />
  </a>;
}

export function useRaffleSummary() {
  const [status, setStatus] = useState<RaffleView['status']>('draft');
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => { void call<{ status: RaffleView['status'] }>('raffle', {
      signal:controller.signal,cache:'no-store',
    },{mode:'summary'}).then(result => setStatus(result.status)).catch(() => {}); };
    refresh();
    const timer = window.setInterval(refresh,60_000);
    window.addEventListener('focus',refresh,{signal:controller.signal});
    return () => { controller.abort();window.clearInterval(timer); };
  },[]);
  return status;
}

function useRaffleView(owner?: string) {
  const [view,setView] = useState<RaffleView>();
  const [error,setError] = useState('');
  const [revision,setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => { void call<RaffleView>('raffle',{signal:controller.signal,cache:'no-store'})
      .then(value => { if (!controller.signal.aborted) { setView(value);setError(''); } })
      .catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); }); };
    load();
    const timer = window.setInterval(load,60_000);
    window.addEventListener('focus',load,{signal:controller.signal});
    return () => { controller.abort(); window.clearInterval(timer); };
  },[owner,revision]);
  return { view,error,refresh: () => setRevision(value => value+1) };
}

export function RaffleLive({ owner, back, signIn, sell, edit, seen }: {
  owner?: string; back: () => void; signIn: (register: boolean) => void; sell: () => void; edit: () => void; seen: () => void;
}) {
  const { view,error,refresh } = useRaffleView(owner);
  useEffect(() => {
    if (!view?.pendingNotice) return;
    void call('raffle',post({op:'read-notice'})).then(seen).catch(() => {});
  },[view?.pendingNotice?.slot]);
  return <section data-guide="kerstloting" className="raffle">
    <button type="button" className="text-button back raffle-back" onClick={back}><ArrowLeft aria-hidden /> Home</button>
    {error && <p role="alert" className="error">{error} <button className="secondary" onClick={() => refresh()}>Probeer opnieuw</button></p>}
    {!view && !error && <p role="status">Je lotenstand laden…</p>}
    {view?.status === 'draft' && <><h1>Kerstloting</h1><p>De kerstloting is nog niet geopend.</p></>}
    {view && view.status !== 'draft' && <RafflePage view={view} signIn={signIn} sell={sell} edit={edit}
      accept={async () => { await call('raffle',post({op:'accept',version:view.version})); refresh(); }} />}
  </section>;
}

export function RaffleFilm({ ready, autoPlay = false }: { ready: boolean; autoPlay?: boolean }) {
  const [opened,setOpened] = useState(false);
  const [failed,setFailed] = useState(false);
  const playing = ready && (autoPlay || opened);
  return <div className={autoPlay ? 'raffle-film raffle-film-lead' : 'raffle-film'}>
    {playing ? <>
      <video controls playsInline autoPlay={autoPlay} muted={autoPlay} preload={autoPlay ? 'metadata' : 'none'}
        poster={poster} aria-label="SukuFeni kerstloting, 46 seconden" onError={() => setFailed(true)}>
        <source src={video} type="video/mp4" onError={() => setFailed(true)} />
      </video>
      {failed ? <p role="status">De video laadt niet. Je kunt hieronder verder.</p> :
        autoPlay && <small>Zet het geluid aan via de videoknop.</small>}
      {!autoPlay && <button type="button" className="text-button" onClick={() => {setOpened(false);setFailed(false);}}>Sluit video</button>}
    </> : <div className="raffle-film-preview">
      <img src={poster} alt="" width="52" height="76" />
      {ready ? <button type="button" className="text-button raffle-play" onClick={() => setOpened(true)}>
        <Play aria-hidden /> <span><strong>Bekijk de actie in 46 seconden</strong><small>Verticale video met geluid</small></span>
      </button> : <span><strong>Campagneposter V3</strong><small>De video is in deze preview nog niet beschikbaar.</small></span>}
    </div>}
  </div>;
}

const reasonText: Record<RafflePosition['reason'],string> = {
  product:'Zet één geldig product te koop om mee te doen.',
  blocked:'Dit account komt momenteel niet in aanmerking.',
  excluded:'Je deelname komt na controle niet in aanmerking. In de voorwaarden staat hoe je bezwaar maakt.',
  existing:'Dit account is vóór de deelnameperiode aangemaakt en valt buiten de voorwaarden.',
  consent:'Lees de actievoorwaarden en bevestig je deelname.',
  verification:'Je deelname wacht op controle.',
  images:'Voeg de ontbrekende afbeeldingen toe voor een derde lot.',
  logo_review:'Je afbeeldingen zijn aanwezig. De bonus wacht op controle.',
  qualified:'Je doet mee!',
};

function TicketCodes({ codes }: { codes: string[] }) {
  return <ul className="raffle-codes" aria-label="Mijn lotcodes">
    {codes.map(code => <li key={code}><Ticket aria-hidden /><code>{code}</code></li>)}
  </ul>;
}

function PersonalTickets({ codes, holder }: { codes: string[]; holder: string }) {
  return <ul className="raffle-personal-tickets" aria-label="Mijn lotcodes">
    {codes.map(code => <li key={code} className="raffle-personal-ticket">
      <img src="/promo/kerst/kerstlot.webp" alt="SukuFeni Kerstlot" width="1080" height="517" />
      <span className="raffle-ticket-holder">Voor {holder}</span>
      <code className="raffle-ticket-code">{code}</code>
    </li>)}
  </ul>;
}

export function RaffleProfileTickets({ owner, holder, open }: { owner: string; holder: string; open: () => void }) {
  const { view,error,refresh } = useRaffleView(owner);
  const heading = useId();
  if (view?.status === 'draft' || view?.status === 'scheduled') return null;
  const position = view?.position;
  return <aside className="raffle-card raffle-profile" aria-labelledby={heading} data-guide="kerstloting-profiel">
    <div className="raffle-position-title"><Ticket aria-hidden /><h2 id={heading}>Mijn kerstloten</h2>
      {position && <strong className="raffle-count" aria-label={position.count+(position.count===1?' lot':' loten')}>{position.count}</strong>}
    </div>
    {error && <p role="status">Je lotenstand kon niet worden geladen. <button type="button" className="text-button" onClick={refresh}>Probeer opnieuw</button></p>}
    {!position && !error && <p role="status">Je lotenstand laden…</p>}
    {position && <>
      <p>{view.status === 'open' ? reasonText[position.reason] :
        view.status === 'published' ? position.result ? 'Je hebt gewonnen: ' + position.result + '.' : 'Bekijk de uitslag van de kerstloting.' : 'De deelname is gesloten.'}</p>
      {!!position.ticketCodes?.length && <PersonalTickets codes={position.ticketCodes} holder={holder} />}
      {view.status === 'open' && !!position.ticketCodes?.length && <small>Je loten worden definitief bij het sluiten van de actie.</small>}
    </>}
    <button type="button" className="text-button raffle-profile-open" onClick={open}>Bekijk Kerstloting <ChevronRight aria-hidden /></button>
  </aside>;
}

export function RafflePage({ view, signIn, sell, edit, accept, demo = false }: {
  view: RaffleView; signIn: (register: boolean) => void; sell: () => void; edit: () => void;
  accept: () => Promise<void>; demo?: boolean;
}) {
  const [share,setShare] = useState('');
  const [problem,setProblem] = useState('');
  const [saving,setSaving] = useState(false);
  const [termsOpen,setTermsOpen] = useState(false);
  const p = view.position;
  const closed = ['closed','frozen','drawn','published'].includes(view.status);
  async function shareAction() {
    const url = new URL(rafflePath,location.origin).href;
    try {
      if (navigator.share) await navigator.share({title:'SukuFeni Kerstloting',url});
      else { await navigator.clipboard.writeText(url);setShare('Link gekopieerd.'); }
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) setShare(url);
    }
  }
  async function join() {
    setSaving(true);setProblem('');
    try { await accept(); }
    catch (reason) { setProblem(errorText(reason)); }
    finally { setSaving(false); }
  }
  return <div className="raffle-body">
    {view.status === 'open' && <RaffleFilm ready={!!view.mediaReady} autoPlay />}
    <header className="raffle-hero">
      <Gift aria-hidden />
      <div><p>SukuFeni Kerstloting</p><h1>Start het jaar goed</h1>
        <p>Win <strong>SRD 500</strong> of één van vijf belkaarten van SRD 50.</p>
        <small>Meedoen t/m 31 december 2026 · Uitslag op 3 januari 2027</small>
      </div>
      <Guide screen="kerstloting" />
    </header>
    {view.status !== 'open' && <RaffleFilm ready={!!view.mediaReady} />}
    <section className="raffle-card raffle-position" aria-labelledby="raffle-position-title">
      <div className="raffle-position-title"><Ticket aria-hidden /><h2 id="raffle-position-title">Mijn loten</h2>
        {p && <strong className="raffle-count" aria-label={p.count+' '+(p.count===1?'lot':'loten')}>{p.count}</strong>}
      </div>
      {view.status === 'scheduled' ? <p>De deelnameperiode is nog niet begonnen.</p> :
      closed ? <>
        <p>{view.status === 'published' ? 'De uitslag staat hieronder.' : 'De deelname is gesloten. De winnaars worden op 3 januari bekendgemaakt.'}</p>
        {p?.ticketCodes?.length ? <details><summary>Bekijk mijn definitieve lotcodes</summary><TicketCodes codes={p.ticketCodes} /></details> : null}
        {view.status === 'published' && p && <p className="raffle-result" role="status">
          {p.result ? 'Gefeliciteerd! Je prijs: ' + p.result + '. Bekijk je persoonlijke melding.' :
            p.count ? 'Je hebt deze editie geen prijs gewonnen.' : 'Je had voor deze editie geen geldig lot.'}
        </p>}
        {!p && <button className="secondary" onClick={() => signIn(false)}>Log in voor je eigen stand</button>}
      </> : !p ? <>
        <p>Maak gratis een account aan of log in om je lotenstand te zien.</p>
        <div className="raffle-actions">
          <button className="primary raffle-register" onClick={() => signIn(true)}>Maak een account</button>
          <button className="secondary" onClick={() => signIn(false)}>Log in</button>
        </div>
      </> : <>
        <p role="status">{reasonText[p.reason]}</p>
        {!!p.ticketCodes?.length && <details><summary>Bekijk mijn lotcodes</summary><TicketCodes codes={p.ticketCodes} /></details>}
        {p.reason === 'product' && <button className="primary raffle-sell" onClick={sell}>Zet 1 product te koop</button>}
        {p.reason === 'images' && <><ul>{!p.avatar && <li>Bedrijfslogo als profielfoto</li>}{!p.cover && <li>Omslagfoto</li>}</ul>
          <button className="secondary raffle-edit" onClick={edit}>Voeg je afbeeldingen toe</button></>}
        {p.reason === 'consent' && <button className="secondary" onClick={() => { setTermsOpen(true);document.querySelector('.raffle-terms')?.scrollIntoView(); }}>Lees de actievoorwaarden</button>}
      </>}
    </section>
    {view.status === 'published' && <section className="raffle-card" aria-labelledby="raffle-results">
      <h2 id="raffle-results">Winnaars</h2>
      <ul className="raffle-winners">{view.awards?.map(award => <li key={award.slot}>
        <strong>{rafflePrizes[award.slot-1]}</strong><code>{award.ticket}</code>
      </li>)}</ul>
      <p>Bekendmaking via lotcodes. We vragen nooit om betaling of een wachtwoord.</p>
    </section>}
    <section className="raffle-card" aria-labelledby="raffle-how">
      <h2 id="raffle-how">Zo doe je mee</h2>
      <ol>
        <li>Log in en plaats tijdens de actie minimaal één geldig product.</li>
        <li>Als <strong>Particulier</strong> krijg je 1 lot. Als <strong>Ondernemer / professional</strong> met bedrijfsnaam krijg je 2 loten.</li>
        <li>Met je bedrijfslogo als profielfoto én een omslagfoto kun je als ondernemer 3 loten in totaal krijgen.</li>
      </ol>
      {!closed && <button className="text-button raffle-share" onClick={() => void shareAction()}><Share2 aria-hidden /> Deel de actie</button>}
      {!closed && <small>Delen is vrijwillig en levert geen lot op.</small>}
      {share && <p role="status">{share}</p>}
    </section>
    <details className="raffle-card raffle-terms" open={termsOpen} onToggle={event => setTermsOpen(event.currentTarget.open)}>
      <summary>{demo ? 'Conceptvoorwaarden' : 'Actievoorwaarden'}</summary>
      {view.version && <small>Versie {view.version}</small>}
      <p className="raffle-terms-text">{view.terms}</p>
      {p?.reason === 'consent' && !closed && <button className="primary" disabled={saving} onClick={() => void join()}>
        {saving ? 'Opslaan…' : 'Ik doe mee'}
      </button>}
      {problem && <p role="alert" className="error">{problem}</p>}
    </details>
  </div>;
}

const commands = {
  freeze:['Loten vastleggen','LOTEN VASTLEGGEN'],draw:['Online trekking starten','TREK WINNAARS'],
  publish:['Winnaars bekendmaken','MAAK WINNAARS BEKEND'],
} as const;
const reviewLabels = { exclude:'Uitsluiten',restore:'Uitsluiting herstellen',verify:'Voorwaarden gecontroleerd',
  'approve-logo':'Afbeeldingen goedkeuren','revoke-logo':'Beeldgoedkeuring intrekken' } as const;
const stages = { selected:'Geselecteerd',contacted:'Contact opgenomen',accepted:'Geaccepteerd',issued:'Uitgegeven',
  received:'Ontvangen',expired:'Vervallen',unclaimed:'Niet opgeëist' } as const;
const nextStages = { selected:'contacted',contacted:'accepted',accepted:'issued',issued:'received' } as const;

export function RaffleAdminPanel({ data, act, move, exportTickets, demo = false }: {
  data: RaffleAdminView; act: (command: RaffleCommand) => Promise<void>; move?: (step: number) => void;
  exportTickets: string; demo?: boolean;
}) {
  const [confirm,setConfirm] = useState('');
  const [reason,setReason] = useState('');
  const [selected,setSelected] = useState('');
  const [review,setReview] = useState<keyof typeof reviewLabels>('verify');
  const [busy,setBusy] = useState(false);
  const [feedback,setFeedback] = useState('');
  const [failed,setFailed] = useState(false);
  const toRun = data.status==='closed' ? 'freeze' : data.canDraw ? 'draw' : data.canPublish ? 'publish' : undefined;
  const reviewing = data.status === 'open';
  async function submit(operation: RaffleCommand) {
    if (busy) return;
    setBusy(true);setFailed(false);setFeedback('');
    try { await act(operation);setConfirm('');setReason('');setFeedback('Opgeslagen.'); }
    catch (reason) { setFailed(true);setFeedback(errorText(reason)); }
    finally { setBusy(false); }
  }
  return <section className="raffle raffle-admin" data-guide="kerstloting-beheer">
    <header className="raffle-admin-title"><h1>Kerstloting beheren</h1><Guide screen="kerstloting-beheer" /></header>
    {!data.approved && <p className="slot-panel">Concept. De campagne wacht op goedgekeurde voorwaarden.</p>}
    {demo && <p className="slot-panel">Oefenomgeving met fictieve accounts en lotcodes.</p>}
    <section className="raffle-card"><h2>Deelnames</h2>
      <dl className="raffle-stats">
        <div><dt>Deelnemers</dt><dd>{data.stats.participants}</dd></div>
        <div><dt>Particulier</dt><dd>{data.stats.private}</dd></div>
        <div><dt>Ondernemer</dt><dd>{data.stats.business}</dd></div>
        <div><dt>Loten</dt><dd>{data.stats.tickets}</dd></div>
        <div><dt>Uitzonderingen</dt><dd>{data.stats.exceptions}</dd></div>
      </dl>
      {reviewing && <button type="button" className="secondary" disabled={busy} onClick={() => void submit({op:'reconcile'})}>Herbereken de lotenstand</button>}
      {data.entries.length>0 && <details className="raffle-checks"><summary>Controleer deelnemers</summary>
        <ul>{data.entries.map(entry => <li key={entry.id}><button type="button" className="text-button" onClick={() => setSelected(entry.id)}>
          <code>{entry.id}</code> · {entry.count} {entry.count===1?'lot':'loten'}
        </button><small>{reasonText[entry.reason]}</small>{entry.listing && reviewing && <a href={'/?listing='+entry.listing} target="_blank" rel="noopener">Controleer advertentie</a>}</li>)}</ul>
        {move && <div className="raffle-actions"><button className="secondary" onClick={() => move(-1)}>Vorige</button>
          <button className="secondary" disabled={!data.more} onClick={() => move(1)}>Volgende</button></div>}
      </details>}
      {reviewing && selected && <form onSubmit={event => {event.preventDefault();void submit({op:'review',id:selected,review,reason});}}>
        <p>Geselecteerd account <code>{selected}</code></p>
        <label>Besluit<select value={review} onChange={event => setReview(event.target.value as keyof typeof reviewLabels)}>
          {Object.entries(reviewLabels).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>Reden<input value={reason} onChange={event => setReason(event.target.value)} minLength={4} maxLength={500} required /></label>
        <button className="primary" disabled={busy}>Besluit opslaan</button>
      </form>}
    </section>
    {['frozen','drawn','published'].includes(data.status) && <a className="secondary raffle-export" href={exportTickets} download>Exporteer definitieve lotenlijst</a>}
    {toRun && <form className="raffle-card raffle-admin-confirm" onSubmit={event => {
      event.preventDefault();void submit({op:toRun,confirm});
    }}>
      <h2>{commands[toRun][0]}</h2>
      <label>Typ {commands[toRun][1]}<input value={confirm} onChange={event => setConfirm(event.target.value)} autoComplete="off" /></label>
      <button className="primary" disabled={busy || confirm !== commands[toRun][1]}>{commands[toRun][0]}</button>
    </form>}
    {data.awards.length>0 && <section className="raffle-card">
      <h2>Vastgelegde uitslag</h2><p>Beschikbare reserves <strong>{data.reserveCount}</strong></p>
      <ul className="raffle-winners">{data.awards.map(award => {
        const next = nextStages[award.stage as keyof typeof nextStages];
        return <li key={award.slot}>
          <strong>{rafflePrizes[award.slot-1]}</strong><code>{award.ticket}</code>
          <small>{stages[award.stage as keyof typeof stages] ?? award.stage}</small>
          {data.status === 'published' && next && <details><summary>Prijs afhandelen</summary>
            <label>Reden<input value={reason} onChange={event => setReason(event.target.value)} maxLength={500} /></label>
            <div className="raffle-actions">
              <button className="secondary" disabled={busy || reason.trim().length<4} onClick={() => void submit({op:next,slot:award.slot,reason})}>{stages[next]}</button>
              {award.stage === 'contacted' && <button className="secondary" disabled={busy || reason.trim().length<4}
                onClick={() => void submit({op:'promote',slot:award.slot,reason})}>Volgende reserve</button>}
            </div>
          </details>}
        </li>;
      })}</ul>
    </section>}
    {feedback && <p role={failed?'alert':'status'} className={failed?'error':'raffle-result'}>{feedback}</p>}
    {data.audit.length>0 && <details className="raffle-card"><summary>Controlelog</summary>
      <ul>{data.audit.map((item,i) => <li key={item.at+':'+i}>{item.reason} <small>{new Date(item.at).toLocaleString('nl-SR',{timeZone:'America/Paramaribo'})}</small></li>)}</ul>
    </details>}
  </section>;
}

export function RaffleAdminLink({ open }: { open: () => void }) {
  const [allowed,setAllowed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void call<{allowed:boolean}>('raffle',{signal:controller.signal},{mode:'access'})
      .then(value => {if (!controller.signal.aborted) setAllowed(value.allowed);}).catch(()=>{});
    return () => controller.abort();
  },[]);
  return allowed ? <button type="button" className="secondary raffle-admin-link" onClick={open}>Kerstloting beheren</button> : null;
}

export function RaffleAdmin() {
  const [data,setData] = useState<RaffleAdminView>();
  const [error,setError] = useState('');
  const [page,setPage] = useState(0);
  const read = () => call<RaffleAdminView>('raffle',{cache:'no-store'},{mode:'admin',page:String(page)});
  useEffect(() => {
    let mounted = true;
    void read().then(result => { if (mounted) { setData(result);setError(''); } }).catch(reason => { if (mounted) setError(errorText(reason)); });
    return () => { mounted=false; };
  },[page]);
  async function act(command: RaffleCommand) {
    if (command.op === 'reconcile') {
      let after: string | undefined;
      do {
        const result: { next?: string } = await call('raffle',post({op:command.op,after}),{mode:'admin'});
        after=result.next;
      } while (after);
    } else await call('raffle',post(command),{mode:'admin'});
    setData(await read());
  }
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p role="status">Kerstlotingbeheer laden…</p>;
  return <RaffleAdminPanel data={data} act={act} move={step => setPage(value=>Math.max(0,value+step))}
    exportTickets={endpoint('raffle',{mode:'export'})} />;
}
