import { SellerSlots } from './Slots';
import { say } from './Seri';
import { Capacitor } from '@capacitor/core';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Camera, ImagePlus } from 'lucide-react';
import type { PhotoOffer } from './photo-market';
import { categories, conditions, districts, payments, type Listing } from './catalog';
import { call, endpoint, errorText, localDraft, preparePhoto, type Draft } from './client';

export function Options({ choices, empty }: { choices: readonly string[]; empty: string }) {
  return <><option value="">{empty}</option>{choices.map(option => <option key={option}>{option}</option>)}</>;
}

export function Seller({ userId, signIn, onBack, onPublished, listing, prefill, photoOffer }: {
  userId: string | undefined; signIn: () => void; onBack: () => void; onPublished: () => void; listing?: Listing; prefill?: { title: string; category: string; district: string }; photoOffer?: PhotoOffer;
}) {
  const [draft, setDraft] = useState<Draft>((): Draft => listing ? { id: listing.id, step: 3, fields: {
    title: listing.title, category: listing.category, subcategory: listing.subcategory,
    price: listing.price, negotiable: listing.negotiable ? 'on' : '', condition: listing.condition,
    district: listing.district, payment: listing.payment, description: listing.description,
  } } : {
    id: crypto.randomUUID(), step: photoOffer?.photo ? 2 : 1, photo: photoOffer?.photo,
    fields: photoOffer ? {
      title:photoOffer.title,category:photoOffer.category,subcategory:photoOffer.subcategory,
      district:photoOffer.district,price:photoOffer.price,targetRequest:photoOffer.targetRequest ?? '',
    } : prefill ?? {},
  });
  const [saved, setSaved] = useState<Draft>();
  const [deviceDraft, setDeviceDraft] = useState<Draft>();
  const [photoUrl, setPhotoUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const extraHeading = useRef<HTMLLegendElement>(null);
  const stage = useRef<HTMLHeadingElement>(null);
  const { id, step, fields, photo } = draft;
  const service = fields.category === 'Diensten';
  const subs = categories[fields.category] ?? [];
  const owner = userId ?? 'guest';

  useEffect(() => {
    if (listing) return;
    let active = true;
    setSaved(undefined);
    setDeviceDraft(undefined);
    Promise.all([localDraft(owner), userId ? localDraft('guest') : undefined])
      .then(([account, device]) => { if (active) { setSaved(account); setDeviceDraft(device); } })
      .catch(() => {});
    return () => { active = false; };
  }, [owner, listing, userId]);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function go(next: number) {
    setDirection(next < step ? 'back' : 'forward');
    setDraft(current => ({ ...current, step: next }));
    requestAnimationFrame(() => (next === 3 ? extraHeading.current : stage.current)?.focus());
  }

  async function choose(file: File) {
    setBusy(true);
    setError('');
    try {
      const next = await preparePhoto(file);
      setDraft(current => ({ ...current, photo: next }));
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  function update(key: string, value: string) {
    setDraft(current => ({
      ...current,
      fields: { ...current.fields, [key]: value, ...(key === 'category' ? { subcategory: '' } : {}) },
    }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (step < 3) return go(step + 1);
    if (!navigator.onLine) {
      if (listing) setError('Je hebt internet nodig om wijzigingen op te slaan.');
      else await save('Concept bewaard op dit apparaat. Plaats je advertentie zodra je weer online bent.');
      return;
    }
    if (!userId) return signIn();
    if (!listing && !photo) return go(1);
    setBusy(true);
    try {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.set(key, value);
      if (photo) form.set('photo', photo);
      form.set('id', id);
      await call(listing ? 'edit' : 'publish', { method: 'POST', body: form });
      if (!listing) {
        await localDraft(owner, null, id).catch(() => {});
        if (userId) await localDraft('guest', null, id).catch(() => {});
      }
      onPublished();
    } catch (error) {
      say(listing ? 'Opslaan is niet gelukt. Controleer je gegevens.' : 'Plaatsen is niet gelukt. Kijk even naar de foutmelding.', 'oops');
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function save(message = 'Concept bewaard op dit apparaat.') {
    setError('');
    try {
      await localDraft(owner, draft);
      setSaved(draft);
      say(message);
    } catch (error) {
      setError(errorText(error));
    }
  }

  return <section data-guide={listing ? 'edit' : step === 1 ? 'sell' : step === 2 ? 'details' : 'publish'}>
    <button className="text-button back" type="button" disabled={busy} onClick={() => listing || step === 1 ? onBack() : go(step - 1)}><ArrowLeft aria-hidden /> Terug</button>
    <h1>{listing ? 'Advertentie bewerken' : 'Artikel verkopen'}</h1>
    {fields.targetRequest && <p className="slot-panel">Bij het plaatsen kan de koper je aanbod met foto bij Passende advertenties zien.</p>}
    {userId && !listing && <SellerSlots key={userId} />}
    {!listing && <>
    <div className="seller-progress" aria-hidden="true" data-details={step > 1}><span /><span /></div>
    <h2 ref={stage} tabIndex={-1}>{step === 1 ? 'Stap 1 van 2 · Foto' : 'Stap 2 van 2 · Gegevens'}</h2>
    {saved && saved.id !== id && <button className="secondary" type="button" onClick={() => setDraft(saved)}>Ga verder met je concept</button>}
    {deviceDraft && deviceDraft.id !== id && deviceDraft.id !== saved?.id &&
      <button className="secondary" type="button" onClick={() => setDraft(deviceDraft)}>Open concept van dit apparaat</button>}
    {step === 1 && <p>Gebruik een duidelijke foto van je artikel of een voorbeeld van je werk.</p>}
    </>}
    <form onSubmit={submit}>
      <div key={step === 1 ? 'photo' : 'details'} className={step === 1 ? 'photo-picker step-enter' : 'photo-picker compact step-enter'} data-direction={direction}>
        {(photo && photoUrl) || listing ? <img src={(photo && photoUrl) || endpoint('photo', { id })} alt="Foto van je artikel" /> :
          <div className="photo-empty"><ImagePlus size={54} aria-hidden /><span>Voeg een foto toe</span></div>}
        <div className="photo-actions">
          <label className="upload">
            <ImagePlus aria-hidden />{photo || listing ? 'Foto wijzigen' : Capacitor.isNativePlatform() ? 'Kies een foto' : 'Maak of kies een foto'}
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void choose(file);
            }} />
          </label>
          {Capacitor.isNativePlatform() && <label className="upload">
            <Camera aria-hidden />Maak een foto
            <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void choose(file);
            }} />
          </label>}
        </div>
      </div>
      {step >= 2 && <div className="seller-fields step-enter" data-direction={direction}>
        <label>{service ? 'Naam van je dienst' : 'Naam'}<input required minLength={2} maxLength={100} value={fields.title ?? ''} onChange={event => update('title', event.target.value)} /></label>
        <label>Categorie<select required value={fields.category ?? ''} onChange={event => update('category', event.target.value)}>
          <Options choices={Object.keys(categories)} empty="Kies een categorie" />
        </select></label>
        {subs.length > 0 && <label>Subcategorie<select required value={fields.subcategory ?? ''} onChange={event => update('subcategory', event.target.value)}>
          <Options choices={subs} empty="Kies een subcategorie" />
        </select></label>}
        <label>Prijs <span className="price-input"><span>SRD</span><input required inputMode="decimal" pattern="[0-9]{1,9}([.,][0-9]{1,2})?" value={fields.price ?? ''} onChange={event => update('price', event.target.value)} /></span></label>
        <label className="checkbox"><input type="checkbox" checked={fields.negotiable === 'on'} onChange={event => update('negotiable', event.target.checked ? 'on' : '')} /> Prijs is bespreekbaar</label>
      </div>}
      {step === 3 && <fieldset className="seller-extra step-enter">
        <legend tabIndex={-1} ref={extraHeading}>{service ? 'District en betaling' : 'Conditie, district en betaling'}</legend>
        {([{ key: 'condition', label: 'Conditie', choices: conditions }, { key: 'district', label: 'District', choices: districts }, { key: 'payment', label: 'Betaalmethode', choices: payments }]).filter(field => !service || field.key !== 'condition').map(field =>
          <label key={field.key}>{field.label}<select required value={fields[field.key] ?? ''} onChange={event => update(field.key, event.target.value)}>
            <Options choices={field.choices} empty={'Kies ' + field.label.toLowerCase()} />
          </select></label>
        )}
      </fieldset>}
      {(listing || (service && step === 3)) && <label>{service ? 'Wat houdt je dienst in?' : 'Extra details (optioneel)'}
        <textarea rows={4} maxLength={1000} value={fields.description ?? ''}
          placeholder={service ? 'Beschrijf wat je doet, wat bij de prijs hoort en waar je werkt' : 'Bijvoorbeeld merk, maat, accessoires of beschadigingen'} onChange={event => update('description', event.target.value)} />
      </label>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy || (!listing && !photo)}>{busy ? 'Even wachten…' : listing ? 'Wijzigingen opslaan' : step < 3 ? 'Verder' : userId ? 'Plaats advertentie' : 'Log in om te plaatsen'}</button>
      {!listing && <button className="text-button centered" type="button" disabled={busy} onClick={() => void save()}>Bewaar als concept</button>}
    </form>
  </section>;
}
