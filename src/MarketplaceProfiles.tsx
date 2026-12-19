import { ProfileCover, profilePhotoUrl } from './ProfileAppearance';
import { Building2, ChevronRight, Globe2, MessageCircle, Pencil, Phone, Plus, Share2, Wrench } from 'lucide-react';
import { useEffect, useState, type ReactNode, type Ref } from 'react';
import type { Listing } from './catalog';
import { Chat } from './Chat';
import { call, errorText } from './client';
import { listingPhoto } from './Discovery';
import { listingLink } from './listingLink';
import { businessWhatsAppNumber, listingPrice, publicProfilePath, type BusinessInfo, type CatalogKind, type ProfileAppearanceData, type SearchType } from './marketplace';

const searchLabels = { products: 'Producten', services: 'Diensten', businesses: 'Bedrijven' };
const canonical = 'https://baiseri.mtswebapps.com';

export function MarketplaceTabs({ value, onChange, directory = false }: {
  value: SearchType; onChange: (value: SearchType) => void; directory?: boolean;
}) {
  const types: SearchType[] = directory ? ['products', 'services', 'businesses'] : ['products', 'services'];
  return <div className="market-tabs" role="group" aria-label="Soort resultaat">
    {types.map(type => <button key={type} type="button" aria-pressed={value === type}
      onClick={() => onChange(type)}>{searchLabels[type]}</button>)}
  </div>;
}

export function AccountType({ business, onChange }: { business: boolean; onChange: (value: boolean) => void }) {
  return <div className="market-account-type">
    <strong>Hoe gebruik je BaiSeri?</strong>
    <div className="market-tabs" role="group" aria-label="Accounttype">
      <button type="button" aria-pressed={!business} onClick={() => onChange(false)}>Particulier</button>
      <button type="button" aria-pressed={business} onClick={() => onChange(true)}>Ondernemer / professional</button>
    </div>
  </div>;
}

export function BusinessFields({ value, onChange, confirmed, onConfirm }: {
  value: BusinessInfo; onChange: (value: BusinessInfo) => void; confirmed: boolean; onConfirm: (value: boolean) => void;
}) {
  return <>
    <p className="market-public-notice"><Globe2 aria-hidden /> Iedereen kan deze gegevens zien op je profiel, ook zonder account.</p>
    <label>Bedrijfsnaam<input autoComplete="organization" maxLength={80} minLength={2} required
      value={value.business_name} onChange={e => onChange({ ...value, business_name: e.target.value })} /></label>
    <label><span>Zakelijk contactnummer <small>optioneel</small></span><input type="tel" autoComplete="tel" maxLength={24}
      value={value.phone} onChange={e => onChange({ ...value, phone: e.target.value, whatsapp_enabled: false })} /></label>
    {businessWhatsAppNumber(value.phone) && <label className="checkbox market-confirm">
      <input type="checkbox" checked={!!value.whatsapp_enabled} onChange={e => onChange({ ...value, whatsapp_enabled: e.target.checked })} />
      Toon WhatsApp voor dit zakelijke nummer
    </label>}
    <label><span>Facebookpagina <small>optioneel</small></span><input inputMode="url" maxLength={300}
      placeholder="facebook.com/…" value={value.facebook} onChange={e => onChange({ ...value, facebook: e.target.value })} /></label>
    <label><span>Website <small>optioneel</small></span><input inputMode="url" autoComplete="url" maxLength={300}
      placeholder="https://…" value={value.website} onChange={e => onChange({ ...value, website: e.target.value })} /></label>
    <label className="checkbox market-confirm"><input type="checkbox" required checked={confirmed} onChange={e => onConfirm(e.target.checked)} />
      Ik ga akkoord dat BaiSeri deze bedrijfsgegevens openbaar toont.
    </label>
  </>;
}

export function ListingRow({ item, open, buttonRef }: { item: Listing; open?: () => void; buttonRef?: Ref<HTMLButtonElement> }) {
  const content = <>
    {item.has_photo === false ? <span className="market-tile"><Wrench aria-hidden /></span>
      : <img src={listingPhoto(item)} alt="" loading="lazy" />}
    <span className="market-row-text"><strong>{item.title}</strong><small>{[
      item.category === 'Diensten' ? item.seller_name && (item.seller_name.startsWith('lid-') ? item.seller_name : '@' + item.seller_name) : null,
      item.district, item.category !== 'Diensten' && item.condition,
    ].filter(Boolean).join(' · ')}</small><b>{listingPrice(item)}</b>
    {item.demo && <small className="fixture-label">Voorbeeld</small>}</span>
    <ChevronRight aria-hidden />
  </>;
  return open ? <button type="button" className="market-row" ref={buttonRef} onClick={open}>{content}</button>
    : <a className="market-row" href={listingLink(item.id)}>{content}</a>;
}

type DirectoryEntry = { username: string; business_name: string; district?: string; specialties?: string };
type ResultPage<T> = { items: T[]; next: string | null };

function useMarketPage<T, R extends ResultPage<T>>(action: string, params: Record<string, string>, key: string) {
  const [result, setResult] = useState<{ key: string; data: R }>();
  const [after, setAfter] = useState<{ key: string; cursor: string }>();
  const [error, setError] = useState<{ key: string; message: string }>();
  const [attempt, setAttempt] = useState(0);
  const cursor = after?.key === key ? after.cursor : undefined;
  useEffect(() => {
    const controller = new AbortController();
    setError(undefined);
    call<R>(action, { signal: controller.signal }, { ...params, ...(cursor && { after: cursor }) })
      .then(data => {
        if (controller.signal.aborted) return;
        setResult(current => ({ key, data: { ...data, items: cursor && current?.key === key
          ? [...current.data.items, ...data.items] : data.items } }));
      })
      .catch(reason => { if (!controller.signal.aborted) setError({ key, message: errorText(reason) }); });
    return () => controller.abort();
    // The key encodes every search parameter.
  }, [action, key, cursor, attempt]);
  const data = result?.key === key ? result.data : undefined;
  const message = error?.key === key ? error.message : undefined;
  return { data, previous: result?.data, message, retry: () => setAttempt(count => count + 1),
    loadingMore: !!cursor && cursor === data?.next,
    more: () => { if (data?.next) setAfter({ key, cursor: data.next }); },
  };
}

export function BusinessDirectory({ q, district }: { q: string; district: string }) {
  const { data, message, more, loadingMore, retry } = useMarketPage<DirectoryEntry, ResultPage<DirectoryEntry>>(
    'business-directory', { q, district }, JSON.stringify([q, district]));
  return <section aria-label="Bedrijven">
    {message && <><p className="error" role="alert">{message}</p><button className="secondary" onClick={retry}>Probeer opnieuw</button></>}
    {!data && !message && <p role="status">Bedrijven laden…</p>}
    {data?.items.length === 0 && <p className="empty">Geen bedrijven gevonden.</p>}
    {data && <div className="market-results">{data.items.map(company => <a className="market-row" key={company.username}
      href={publicProfilePath(company.username)} data-public-profile>
      <span className="market-tile"><Building2 aria-hidden /></span>
      <span className="market-row-text"><strong>{company.business_name}</strong>
        <small>{[company.specialties, company.district].filter(Boolean).join(' · ') || '@' + company.username}</small></span>
      <ChevronRight aria-hidden />
    </a>)}</div>}
    {data?.next && !message && <button className="secondary market-more" onClick={more} disabled={loadingMore}>
      {loadingMore ? 'Bedrijven laden…' : 'Meer bedrijven'}
    </button>}
  </section>;
}

type ProfileResult = ResultPage<Listing> & { username: string; district?: string; business?: BusinessInfo; contact_listing?: string; appearance?: ProfileAppearanceData };

function WhatsAppIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2a9.8 9.8 0 0 0-8.5 14.7L2 22l5.5-1.4A9.8 9.8 0 1 0 12 2Zm0 17.8a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 19.8Zm4.4-5.9c-.2-.1-1.4-.7-1.7-.8-.3-.1-.4-.1-.6.2l-.8.9c-.1.2-.3.2-.5.1-1.4-.6-2.5-1.5-3.2-2.8-.2-.3.2-.5.6-1 .1-.2.1-.4 0-.6l-.7-1.7c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4 0-.6.3-.2.2-.8.8-.8 2s.9 2.3 1 2.5c.1.2 1.8 2.7 4.3 3.8 1.6.7 2.2.7 3 .5.5-.1 1.4-.6 1.6-1.1.2-.6.2-1.1.1-1.2l-.6-.4Z" />
  </svg>;
}

function FacebookIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
    <path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.6 4.5-4.6 1.3 0 2.6.2 2.6.2v3h-1.5c-1.5 0-1.9.9-1.9 1.9V12H17l-.5 3.5h-2.8v8.4A12 12 0 0 0 24 12Z" />
  </svg>;
}

export function PublicMarketplaceProfile({ username, ownUsername, userId, signIn, openListing, ownerActions, editProfile, ownerCatalog }: {
  username: string; ownUsername?: string; userId?: string; signIn?: () => void; openListing: (listing: Listing) => void; ownerActions?: ReactNode; editProfile?: () => void;
  ownerCatalog?: { kind: CatalogKind; select: (kind: CatalogKind) => void; add: (kind: CatalogKind) => void };
}) {
  const [localKind, setLocalKind] = useState<CatalogKind>('products');
  const kind = ownerCatalog?.kind ?? localKind;
  const setKind = (type: SearchType) => {
    if (type !== 'businesses') (ownerCatalog?.select ?? setLocalKind)(type);
  };
  const [contact, setContact] = useState<string>();
  const [shareStatus, setShareStatus] = useState('');
  const [showLink, setShowLink] = useState(false);
  const { data, previous, message, more, loadingMore, retry } = useMarketPage<Listing, ProfileResult>(
    'public-profile', { username, kind }, JSON.stringify([username, kind]));
  const header = data ?? previous;
  const business = header?.business;
  const whatsapp = business?.whatsapp_enabled ? businessWhatsAppNumber(business.phone) : '';
  const ownsProfile = !!userId && ownUsername === username;
  const name = business?.business_name ?? username;
  const shareUrl = canonical + publicProfilePath(username);

  async function share() {
    setShareStatus('');
    try {
      if (navigator.share) await navigator.share({ title: name + ' op BaiSeri', url: shareUrl });
      else { await navigator.clipboard.writeText(shareUrl); setShareStatus('Profiellink gekopieerd.'); }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) setShowLink(true);
    }
  }

  return <section className="market-public-profile" data-guide="public-profile">
    {!header && message ? <><h1>Profiel</h1><p className="error" role="alert">{message}</p><button className="secondary" onClick={retry}>Probeer opnieuw</button></> :
    !header ? <p role="status">Profiel laden…</p> : <>
      <ProfileCover name={name} company={!!business}
        avatar={header.appearance?.avatar ? profilePhotoUrl(username, 'avatar', header.appearance.revision) : undefined}
        cover={header.appearance?.cover ? profilePhotoUrl(username, 'cover', header.appearance.revision) : undefined}
        action={<>
          {ownsProfile && editProfile && <button type="button" className="secondary profile-icon-button profile-pencil"
            aria-label="Profiel bewerken" title="Profiel bewerken" onClick={editProfile}><Pencil aria-hidden /></button>}
          <button type="button" className="secondary profile-icon-button" aria-label="Profiel delen"
            title="Profiel delen" onClick={() => void share()}><Share2 aria-hidden /></button>
        </>} />
      <div className="profile-storefront-identity">
        <span className="market-role">{business ? 'Bedrijf' : 'Particulier'}</span>
        <h1>{name}</h1><small>@{header.username}{header.district && ' · ' + header.district}</small>
        {header.appearance?.bio && <p>{header.appearance.bio}</p>}
      </div>
      {header.contact_listing && ownUsername !== username && <button type="button" className="primary profile-storefront-message"
        onClick={() => { setContact(header.contact_listing); if (!userId) signIn?.(); }}>
        <MessageCircle aria-hidden /> Stuur bericht
      </button>}
      {business && (business.phone || business.website || business.facebook) && <div className="profile-contact-buttons" aria-label="Zakelijk contact">
        {business.phone && <a className="secondary profile-icon-button" href={'tel:' + business.phone.replace(/[^+\d]/g, '')}
          aria-label={'Bellen ' + business.phone} title="Bellen"><Phone aria-hidden /></a>}
        {whatsapp && <a className="secondary profile-icon-button" href={'https://wa.me/' + whatsapp} target="_blank"
          rel="noopener noreferrer" aria-label="WhatsApp" title="WhatsApp"><WhatsAppIcon /></a>}
        {business.facebook && <a className="secondary profile-icon-button" href={business.facebook} target="_blank"
          rel="noopener noreferrer" aria-label="Facebook" title="Facebook"><FacebookIcon /></a>}
        {business.website && <a className="secondary profile-icon-button" href={business.website} target="_blank"
          rel="noopener noreferrer" aria-label="Website" title="Website"><Globe2 aria-hidden /></a>}
      </div>}
      {shareStatus && <p role="status">{shareStatus}</p>}
      {showLink && <label>Profiellink<input readOnly value={shareUrl} onFocus={event => event.target.select()} /></label>}
    </>}
    {ownsProfile && ownerActions}
    <div className="profile-storefront-tabs">
      <MarketplaceTabs value={kind} onChange={setKind} />
      {ownsProfile && ownerCatalog && <button type="button" className="secondary profile-add-listing"
        aria-label={kind === 'services' ? 'Dienst toevoegen' : 'Product toevoegen'} onClick={() => ownerCatalog.add(kind)}>
        <Plus aria-hidden /> Toevoegen
      </button>}
    </div>
    {header && !data && !message && <p role="status">Advertenties laden…</p>}
    {data?.items.length === 0 && <p className="empty">{kind === 'services' ? 'Dit profiel heeft nog geen actieve diensten.' : 'Dit profiel heeft nog geen actieve producten.'}</p>}
    {data && <div className="profile-catalog-grid">{data.items.map(item => <button className="profile-catalog-item"
      key={item.id} type="button" onClick={() => openListing(item)}>
      <img src={listingPhoto(item)} alt="" loading="lazy" />
      <span><strong>{item.title}</strong><b>{listingPrice(item)}</b></span>
    </button>)}</div>}
    {header && message && <><p role="alert" className="error">{message}</p><button className="secondary" onClick={retry}>Probeer opnieuw</button></>}
    {data?.next && !message && <button className="secondary market-more" onClick={more} disabled={loadingMore}>
      {loadingMore ? 'Advertenties laden…' : 'Meer advertenties'}
    </button>}
    {contact && userId && <Chat listingId={contact} sellerName={name} onClose={() => setContact(undefined)} />}
  </section>;
}
