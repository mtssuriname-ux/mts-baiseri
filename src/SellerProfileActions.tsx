import { CopyAction, CopyLink, EditableCopy, LayoutHandle } from './SiteCopyEditor';
import type { CopyKey } from './siteCopy';
import { useT } from './Locale';
import { ArrowUp, ChevronRight, Grid2X2Plus, Package, Plus, Store, ShoppingBag, Users, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { call, errorText, post } from './client';
import { Guide } from './Guide';
import { SellerPos } from './SellerPos';
import { publicProfilePath, type CatalogKind } from './marketplace';
import { moduleStatusLabels, sellerModules, type ModuleRequests, type SellerModule } from './sellerModules';
import { SlotPanel, useSellerSlots } from './Slots';

type Sheet = 'profile-listing-type' | 'seller-upgrade' | 'seller-modules' | 'seller-pos';
const moduleIcons = { customers: Users, inventory: Package, orders: ShoppingBag };
const moduleKeys = ['customers', 'inventory', 'orders'] as const;

function ProfileSheet({ topic, title, children, close }: { topic: Sheet; title: CopyKey; children: ReactNode; close: () => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className={'storefront-category-sheet seller-profile-sheet' + (topic === 'seller-pos' ? ' pos-sheet' : '')} data-guide={topic}
    aria-labelledby={heading} onClose={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="storefront-category-header">
      <h2 id={heading}><EditableCopy id={title} /></h2>
      <Guide screen={topic} />
      <button type="button" className="secondary storefront-category-close" aria-label={t("Sluiten")}
        onClick={() => dialog.current?.close()}><X aria-hidden /></button>
    </div>
    {children}
  </dialog>;
}

function ProfileActionRow({ icon: Icon, title, detail, copyId, onClick }: {
  icon: typeof Store; title?: string; detail: ReactNode; copyId?: CopyKey; onClick: () => void;
}) {
  const content = <>
    <span className="seller-profile-icon"><Icon aria-hidden /></span>
    <span><strong>{copyId ? <EditableCopy id={copyId} insideAction /> : title}</strong><small>{detail}</small></span>
    <ChevronRight aria-hidden />
  </>;
  return copyId ? <CopyAction copyId={copyId} type="button" className="seller-profile-row" onClick={onClick}>{content}</CopyAction>
    : <button type="button" className="seller-profile-row" onClick={onClick}>{content}</button>;
}

export function SellerProfileActions({ businessName, username, ownerId, add }: {
  businessName?: string; username: string; ownerId: string; add: (kind: CatalogKind) => void;
}) {
  const business = !!businessName;
  const [sheet, setSheet] = useState<Sheet>();
  const slots = useSellerSlots();
  const close = () => setSheet(undefined);
  const storeLabel = business ? 'profile-public-store' : 'profile-public-person';
  return <div className="seller-profile-actions">
    <div className="seller-profile-primary site-layout-profile-actions"><LayoutHandle region="profile-actions" />
      <CopyAction copyId="profile-create" type="button" className="primary seller-profile-add" onClick={() => setSheet('profile-listing-type')}>
        <Plus aria-hidden /> <EditableCopy id="profile-create" insideAction />
      </CopyAction>
      <CopyLink copyId={storeLabel} className="secondary seller-profile-public" href={publicProfilePath(username)} data-public-profile>
        <Store aria-hidden /> <EditableCopy id={storeLabel} insideAction />
      </CopyLink>
    </div>
    <div className="seller-profile-rows">
      <ProfileActionRow icon={ArrowUp} copyId="profile-upgrade" detail={slots.slots
        ? <>{slots.slots.used} <EditableCopy id="profile-slots-used" insideAction /> {slots.slots.capacity} <EditableCopy id="profile-slots-caption" insideAction /></>
        : <EditableCopy id="profile-upgrade-caption" insideAction />} onClick={() => setSheet('seller-upgrade')} />
      {business && <ProfileActionRow icon={Grid2X2Plus} copyId="profile-modules" detail={<EditableCopy id="profile-modules-caption" insideAction />}
        onClick={() => setSheet('seller-modules')} />}
    </div>
    {sheet === 'profile-listing-type' && <ProfileSheet topic={sheet} title="profile-create" close={close}>
      <div className="profile-listing-choices">
        <ProfileActionRow icon={Package} copyId="profile-choose-product" detail={<EditableCopy id="profile-choose-product-caption" insideAction />} onClick={() => { close(); add('products'); }} />
        <ProfileActionRow icon={Store} copyId="profile-choose-service" detail={<EditableCopy id="profile-choose-service-caption" insideAction />} onClick={() => { close(); add('services'); }} />
      </div>
    </ProfileSheet>}
    {sheet === 'seller-upgrade' && <ProfileSheet topic={sheet} title="profile-upgrade" close={close}>
      <SlotPanel {...slots} showStatus />
    </ProfileSheet>}
    {sheet === 'seller-pos' && <ProfileSheet topic={sheet} title="profile-pos" close={close}>
      <SellerPos ownerId={ownerId} businessName={businessName ?? username} />
    </ProfileSheet>}
    {sheet === 'seller-modules' && <ProfileSheet topic={sheet} title="profile-modules" close={close}><ModuleOptions openPos={() => setSheet('seller-pos')} /></ProfileSheet>}
  </div>;
}

function ModuleOptions({ openPos }: { openPos: () => void }) {
  const t = useT();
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
    try {
      setRequests(await call<ModuleRequests>('seller-modules', post({ module })));
      window.dispatchEvent(new Event('baiseri-refresh'));
    }
    catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return <>
    {!requests && !error && <p role="status">Modules laden…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {!requests && error && <button type="button" className="secondary" onClick={() => {
      setError(''); setAttempt(value => value + 1);
    }}>{t("Probeer opnieuw")}</button>}
    {requests && !choice && <div className="seller-module-list">
      {moduleKeys.map(module => <ProfileActionRow key={module} icon={moduleIcons[module]} title={t(sellerModules[module].label)}
        detail={t(requests[module] ? moduleStatusLabels[requests[module]] : sellerModules[module].description)} onClick={() => { setError(''); setChoice(module); }} />)}
    </div>}
    {requests && choice && <div className="seller-module-detail">
      <h3>{t(sellerModules[choice].label)}</h3>
      <p>{t(sellerModules[choice].description)}</p>
      {choice !== 'inventory' && <p className="field-hint">Deze module is in voorbereiding. Bij goedkeuring krijg je toegang zodra de module beschikbaar is.</p>}
      {choice === 'inventory' && requests[choice] === 'approved'
        ? <button type="button" className="primary seller-pos-open" onClick={openPos}>Open Voorraad &amp; kassa</button>
        : requests[choice] ? <p role="status">{t(moduleStatusLabels[requests[choice]])}</p> :
        <button type="button" className="primary seller-module-request" disabled={busy}
          onClick={() => void request(choice)}>{t(busy ? 'Versturen…' : 'Vraag module aan')}</button>}
      <button type="button" className="text-button" disabled={busy} onClick={() => { setError(''); setChoice(undefined); }}>
        {t("Terug naar modules")}
      </button>
    </div>}
  </>;
}
