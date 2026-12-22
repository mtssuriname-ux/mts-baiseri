import { ArrowUp, ChevronRight, Grid2X2Plus, Package, Plus, Store, ShoppingBag, Users, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { call, errorText, post } from './client';
import { Guide } from './Guide';
import { publicProfilePath, type CatalogKind } from './marketplace';
import { sellerModules, type ModuleRequests, type SellerModule } from './sellerModules';
import { SlotPanel, useSellerSlots } from './Slots';

type Sheet = 'profile-listing-type' | 'seller-upgrade' | 'seller-modules';
const moduleIcons = { customers: Users, inventory: Package, orders: ShoppingBag };
const moduleKeys = ['customers', 'inventory', 'orders'] as const;

function ProfileSheet({ topic, title, children, close }: { topic: Sheet; title: string; children: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="storefront-category-sheet seller-profile-sheet" data-guide={topic}
    aria-labelledby={heading} onClose={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="storefront-category-header">
      <h2 id={heading}>{title}</h2>
      <Guide screen={topic} />
      <button type="button" className="secondary storefront-category-close" aria-label="Sluiten"
        onClick={() => dialog.current?.close()}><X aria-hidden /></button>
    </div>
    {children}
  </dialog>;
}

function ProfileActionRow({ icon: Icon, title, detail, onClick }: {
  icon: typeof Store; title: string; detail: string; onClick: () => void;
}) {
  return <button type="button" className="seller-profile-row" onClick={onClick}>
    <span className="seller-profile-icon"><Icon aria-hidden /></span>
    <span><strong>{title}</strong><small>{detail}</small></span>
    <ChevronRight aria-hidden />
  </button>;
}

export function SellerProfileActions({ business, username, add }: {
  business: boolean; username: string; add: (kind: CatalogKind) => void;
}) {
  const [sheet, setSheet] = useState<Sheet>();
  const slots = useSellerSlots();
  const close = () => setSheet(undefined);
  return <div className="seller-profile-actions">
    <div className="seller-profile-primary">
      <button type="button" className="primary seller-profile-add" onClick={() => setSheet('profile-listing-type')}>
        <Plus aria-hidden /> Advertentie maken
      </button>
      <a className="secondary seller-profile-public" href={publicProfilePath(username)} data-public-profile>
        <Store aria-hidden /> {business ? 'Mijn winkel' : 'Openbaar profiel'}
      </a>
    </div>
    <div className="seller-profile-rows">
      <ProfileActionRow icon={ArrowUp} title="Upgraden" detail={slots.slots
        ? slots.slots.used + ' van ' + slots.slots.capacity + ' actieve plaatsen'
        : 'Je advertentieplaatsen'} onClick={() => setSheet('seller-upgrade')} />
      {business && <ProfileActionRow icon={Grid2X2Plus} title="Modules" detail="Klanten, voorraad en kassa"
        onClick={() => setSheet('seller-modules')} />}
    </div>
    {sheet === 'profile-listing-type' && <ProfileSheet topic={sheet} title="Advertentie maken" close={close}>
      <div className="profile-listing-choices">
        <ProfileActionRow icon={Package} title="Product" detail="Verkoop een artikel" onClick={() => { close(); add('products'); }} />
        <ProfileActionRow icon={Store} title="Dienst" detail="Bied een dienst aan" onClick={() => { close(); add('services'); }} />
      </div>
    </ProfileSheet>}
    {sheet === 'seller-upgrade' && <ProfileSheet topic={sheet} title="Upgraden" close={close}>
      <SlotPanel {...slots} showStatus />
    </ProfileSheet>}
    {sheet === 'seller-modules' && <ProfileSheet topic={sheet} title="Modules" close={close}><ModuleOptions /></ProfileSheet>}
  </div>;
}

function ModuleOptions() {
  const [requests, setRequests] = useState<ModuleRequests>();
  const [choice, setChoice] = useState<SellerModule>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    call<ModuleRequests>('seller-modules', { signal: controller.signal })
      .then(setRequests).catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  }, [attempt]);

  async function request(module: SellerModule) {
    setBusy(true);
    setError('');
    try { setRequests(await call<ModuleRequests>('seller-modules', post({ module }))); }
    catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return <>
    {!requests && !error && <p role="status">Modules laden…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {!requests && error && <button type="button" className="secondary" onClick={() => {
      setError(''); setAttempt(value => value + 1);
    }}>Probeer opnieuw</button>}
    {requests && !choice && <div className="seller-module-list">
      {moduleKeys.map(module => <ProfileActionRow key={module} icon={moduleIcons[module]} title={sellerModules[module].label}
        detail={requests[module] === 'reviewed' ? 'Aanvraag bekeken' : requests[module] === 'pending' ? 'Aanvraag in behandeling'
          : sellerModules[module].description} onClick={() => { setError(''); setChoice(module); }} />)}
    </div>}
    {requests && choice && <div className="seller-module-detail">
      <h3>{sellerModules[choice].label}</h3>
      <p>{sellerModules[choice].description}</p>
      <p className="field-hint">Deze module is in voorbereiding. Je kunt je interesse doorgeven aan de beheerder.</p>
      {requests[choice] ? <p role="status">{requests[choice] === 'pending' ? 'Aanvraag in behandeling.' : 'De beheerder heeft je aanvraag bekeken.'}</p> :
        <button type="button" className="primary seller-module-request" disabled={busy}
          onClick={() => void request(choice)}>{busy ? 'Versturen…' : 'Vraag module aan'}</button>}
      <button type="button" className="text-button" disabled={busy} onClick={() => { setError(''); setChoice(undefined); }}>
        Terug naar modules
      </button>
    </div>}
  </>;
}
