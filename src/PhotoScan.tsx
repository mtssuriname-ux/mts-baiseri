import { DisplayPrice, useListingPrices } from './Pricing';
import { Camera, ImagePlus, Search, Tag, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { call, endpoint, errorText, preparePhoto } from './client';
import { categories } from './catalog';
import { Options } from './Seller';
import type { PhotoAssessment, PhotoOffer } from './photo-market';
import './photo-scan.css';

const requestCount = new Intl.NumberFormat('nl-SR');

export function PhotoScan({ offer, initial }: { offer: (details:PhotoOffer) => void; initial?: PhotoOffer }) {
  const { priceText } = useListingPrices();
  const [photo,setPhoto] = useState<File | undefined>(initial?.photo);
  const [preview,setPreview] = useState('');
  const [query,setQuery] = useState(initial?.title ?? '');
  const [category,setCategory] = useState(initial?.category ?? '');
  const [subcategory,setSubcategory] = useState(initial?.subcategory ?? '');
  const [assessment,setAssessment] = useState<PhotoAssessment>();
  const [busy,setBusy] = useState('');
  const [hint,setHint] = useState('');
  const [error,setError] = useState('');
  const task = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => task.current?.abort(),[]);
  useEffect(() => {
    if (!photo) { setPreview(''); return; }
    const url=URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  },[photo]);

  async function lookup(text: string, group: string, signal: AbortSignal) {
    const data = await call<PhotoAssessment>('photo-market-check',{signal}, {q:text.trim(),category:group});
    if (!signal.aborted) setAssessment(data);
  }

  async function scan(file: File) {
    const controller = new AbortController();
    task.current?.abort();
    task.current = controller;
    setAssessment(undefined);
    setError('');
    setHint('');
    setBusy('Foto voorbereiden…');
    try {
      const prepared = await preparePhoto(file);
      if (controller.signal.aborted) return;
      setPhoto(prepared);
      setBusy('Foto bekijken op dit apparaat…');
      const subject = await import('./photoRecognition').then(module => module.recognizePhoto(prepared)).catch(() => undefined);
      if (controller.signal.aborted) return;
      if (!subject) {
        setHint('Vul zelf in welk artikel op de foto staat.');
        return;
      }
      setQuery(subject.name);
      setCategory(subject.category);
      setSubcategory(subject.subcategory);
      setHint('Herkenning op de foto. Pas de naam aan als je een specifieker merk of model weet.');
      setBusy('Prijzen en zoekvragen vergelijken…');
      await lookup(subject.name,subject.category,controller.signal);
    } catch (failure) {
      if (!controller.signal.aborted) setError(errorText(failure));
    } finally {
      if (!controller.signal.aborted) setBusy('');
    }
  }

  async function check() {
    const controller=new AbortController();
    task.current?.abort();
    task.current=controller;
    setError('');
    setAssessment(undefined);
    setBusy('Prijzen en zoekvragen vergelijken…');
    try { await lookup(query,category,controller.signal); }
    catch (failure) { if (!controller.signal.aborted) setError(errorText(failure)); }
    finally { if (!controller.signal.aborted) setBusy(''); }
  }

  function begin(request?: PhotoAssessment['opportunities'][number]) {
    const categoryForOffer = request?.category || category;
    const suggested = assessment && assessment.prices.count>=3 ? assessment.prices.median : null;
    offer({
      photo,title:request?.query || query.trim(),category:categoryForOffer,
      subcategory:categoryForOffer===category ? subcategory : '',district:request?.district || '',
      price:suggested === null ? '' : suggested.toFixed(2),targetRequest:request?.id,
    });
  }

  return <section className="photo-scan" data-guide="photo-scan">
    <h1>Foto scannen</h1>
    <div className="scan-photo">
      {preview && <img src={preview} alt="Jouw foto van het artikel" />}
      <div className="scan-actions">
        <label className="upload"><Camera size={19} aria-hidden /> Maak een foto
          <input type="file" accept="image/*" capture="environment" disabled={!!busy} onChange={event=>{
            const file=event.target.files?.[0]; event.target.value=''; if(file) void scan(file);
          }} />
        </label>
        <label className="upload"><ImagePlus size={19} aria-hidden /> Kies een foto
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={!!busy} onChange={event=>{
            const file=event.target.files?.[0]; event.target.value=''; if(file) void scan(file);
          }} />
        </label>
      </div>
    </div>
    <p className="scan-privacy">Je foto blijft op dit apparaat tijdens het scannen.</p>
    <form className="scan-form" onSubmit={event=>{event.preventDefault();void check();}}>
      <label>Welk artikel wil je vergelijken?
        <input value={query} required minLength={2} maxLength={100} placeholder="Bijv. Toyota Vitz"
          disabled={!!busy} onChange={event=>{setQuery(event.target.value);setAssessment(undefined);}} />
      </label>
      {hint && <small>{hint}</small>}
      <label>Categorie
        <select value={category} disabled={!!busy} onChange={event=>{setCategory(event.target.value);setSubcategory('');setAssessment(undefined);}}>
          <Options choices={Object.keys(categories)} empty="Alle categorieën" />
        </select>
      </label>
      <button className="primary" type="submit" disabled={!!busy}><Search size={19} aria-hidden /> Check prijs en vraag</button>
    </form>
    {busy && <div className="scan-progress"><p role="status">{busy}</p>
      <button type="button" className="text-button" onClick={() => { task.current?.abort(); setBusy(''); }}>Annuleren</button>
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
    {assessment && <div className="scan-results">
      <section className="scan-panel" aria-labelledby="scan-prices">
        <h2 id="scan-prices"><Tag size={19} aria-hidden /> Vraagprijzen</h2>
        {assessment.prices.count>=3 && assessment.prices.median!==null && assessment.prices.low!==null && assessment.prices.high!==null
          ? <><strong className="scan-price">{priceText({ price: assessment.prices.median })}</strong>
             <p>Midden van {assessment.prices.count} vraagprijzen · {priceText({ price: assessment.prices.low })} tot {priceText({ price: assessment.prices.high })}</p></>
          : <p>{assessment.prices.count ? 'Te weinig vergelijkbare advertenties voor een prijsindicatie.' : 'Geen vergelijkbare actieve advertenties gevonden.'}</p>}
        {!!assessment.listings.length && <ul className="scan-list">
          {assessment.listings.map(item=><li key={item.id}><a href={'/?listing='+encodeURIComponent(item.id)} target="_blank" rel="noopener">
            <img src={endpoint('photo',{id:item.id})} alt="" loading="lazy" />
            <span><strong>{item.title}</strong><small>{item.condition} · {item.district}</small></span><b><DisplayPrice item={item} /></b>
          </a></li>)}
        </ul>}
      </section>
      <section className="scan-panel" aria-labelledby="scan-matches">
        <h2 id="scan-matches"><Users size={19} aria-hidden /> Verkoopkansen</h2>
        <p>{assessment.interested===0 ? 'Geen passende actieve zoekvragen gevonden.'
          : assessment.interested===1 ? '1 koper heeft een mogelijke match.'
          : `${requestCount.format(assessment.interested)} kopers hebben een mogelijke match.`}</p>
        {!!assessment.opportunities.length && <ul className="scan-requests">
          {assessment.opportunities.map(item=><li key={item.id}>
            <strong>{item.query}</strong><small>{item.category || 'Alle categorieën'} · {item.district || 'Alle districten'}</small>
            <button type="button" className="secondary" onClick={()=>begin(item)}>Bied aan bij deze zoekvraag</button>
          </li>)}
        </ul>}
      </section>
      <button type="button" className="secondary scan-general-offer" onClick={()=>begin()}>Maak advertentie</button>
    </div>}
  </section>;
}
