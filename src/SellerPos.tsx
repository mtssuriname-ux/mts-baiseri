import { Plus, Printer } from 'lucide-react';
import { PosReceipt } from './PosReceipt';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { call, endpoint, errorText, post } from './client';
import { currencies, formatMoney, type Currency } from './currency';
import { isPosPayment, posMaxLines, posPayments, surinameDay, type PosDay, type PosItem, type PosLine, type PosPayment, type PosSale } from './pos';
import './seller-pos.css';

const tabs = ['Kassa', 'Voorraad', 'Verkopen'] as const;
type PosTab = typeof tabs[number];
type ItemsPage = { items: PosItem[]; more: boolean };
type Draft = { id: string; currency: Currency; payment: PosPayment; lines: PosLine[]; submitted: boolean };
type ItemEditor = Omit<PosItem, 'revision' | 'price_cents'> & { revision: number | null; price: string };
const paymentOptions = Object.entries(posPayments);
const salesTime = new Intl.DateTimeFormat('nl-SR', { timeZone: 'America/Paramaribo', hour: '2-digit', minute: '2-digit' });
const money = (cents: number | string, currency: Currency) => formatMoney(Number(cents) / 100, currency);

function readDraft(key: string): Draft | undefined {
  try {
    const draft: Draft | null = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (draft?.lines?.length && isPosPayment(draft.payment) && currencies.includes(draft.currency)) return draft;
  } catch { /* Storage may be unavailable. */ }
}

function pageButtons(page: number, more: boolean, navigate: (page: number) => void) {
  return (page > 0 || more) && <div className="pos-buttons">
    <button type="button" className="secondary" disabled={!page} onClick={() => navigate(page - 1)}>Vorige</button>
    <span>Pagina {page + 1}</span>
    <button type="button" className="secondary" disabled={!more} onClick={() => navigate(page + 1)}>Volgende</button>
  </div>;
}

function blankItem(): ItemEditor {
  return { id: crypto.randomUUID(), revision: null, active: true, currency: 'SRD', stock: 0, name: '', price: '' };
}

export function SellerPos({ ownerId, businessName }: { ownerId: string; businessName: string }) {
  const [tab, setTab] = useState<PosTab>('Kassa');
  const storageKey = 'sukufeni:pos-draft:' + ownerId;
  const [draft, setDraft] = useState(() => readDraft(storageKey));
  const [items, setItems] = useState<ItemsPage>();
  const [sales, setSales] = useState<PosDay>();
  const [day, setDay] = useState(surinameDay);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [editor, setEditor] = useState<ItemEditor>();
  const [confirmVoid, setConfirmVoid] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [status, setStatus] = useState('');
  const [lastSale, setLastSale] = useState<PosSale>();
  const [receipt, setReceipt] = useState<PosSale>();
  const checkoutForm = useRef<HTMLFormElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (actionError || status) feedback.current?.scrollIntoView({ block: 'nearest' });
  }, [actionError, status]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError('');
    const options = { signal: controller.signal };
    const load = tab === 'Verkopen'
      ? call<PosDay>('seller-pos', options, { section: 'sales', day, page: String(page) })
        .then(data => { if (!controller.signal.aborted) setSales(data); })
      : call<ItemsPage>('seller-pos', options, { inventory: tab === 'Voorraad' ? '1' : '0', q: query, page: String(page) })
        .then(data => { if (!controller.signal.aborted) setItems(data); });
    void load.catch(error => { if (!controller.signal.aborted) setLoadError(errorText(error)); });
    return () => controller.abort();
  }, [tab, page, query, day, refresh]);

  function saveDraft(next?: Draft) {
    setDraft(next);
    try {
      if (next) localStorage.setItem(storageKey, JSON.stringify(next));
      else localStorage.removeItem(storageKey);
    } catch { /* The active draft remains in memory. */ }
  }

  function showTab(next: PosTab) {
    setTab(next);
    setPage(0);
    setQuery('');
    setEditor(undefined);
    setConfirmVoid(undefined);
    setActionError('');
    setStatus('');
    reload();
  }

  function reload() {
    setItems(undefined);
    setSales(undefined);
    setRefresh(value => value + 1);
  }

  function add(item: PosItem) {
    setActionError('');
    setStatus('');
    if (draft?.submitted) return;
    if (draft && draft.currency !== item.currency) {
      setActionError('Kies artikelen in ' + draft.currency + ' of maak een aparte verkoop.');
      return;
    }
    const cart = draft ?? { id: crypto.randomUUID(), currency: item.currency, payment: 'cash', lines: [], submitted: false };
    const existing = cart.lines.find(line => line.id === item.id);
    if (existing && (existing.price_cents !== item.price_cents || existing.quantity >= Math.min(item.stock, 10000))) {
      setActionError(existing.price_cents !== item.price_cents
        ? 'De prijs is gewijzigd. Verwijder het artikel en voeg het opnieuw toe.'
        : 'Je hebt het beschikbare aantal al toegevoegd.');
      return;
    }
    if (!existing && cart.lines.length >= posMaxLines) {
      setActionError('Voeg maximaal 30 verschillende artikelen per verkoop toe.');
      return;
    }
    const lines = existing
      ? cart.lines.map(line => line.id === item.id ? { ...line, quantity: line.quantity + 1 } : line)
      : [...cart.lines, { id: item.id, name: item.name, price_cents: item.price_cents, quantity: 1 }];
    saveDraft({ ...cart, lines });
  }

  function changeQuantity(id: string, quantity: number) {
    if (!draft || draft.submitted || !Number.isInteger(quantity) || quantity < 0 || quantity > 10000) return;
    const lines = draft.lines.map(line => line.id === id ? { ...line, quantity } : line).filter(line => line.quantity > 0);
    setActionError('');
    saveDraft(lines.length ? { ...draft, lines } : undefined);
  }

  async function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    setActionError('');
    const pending = { ...draft, submitted: true };
    saveDraft(pending);
    try {
      const response = await fetch(endpoint('seller-pos'), post({ action: 'checkout', ...pending }));
      const result = await response.json();
      if (!response.ok) {
        // A known rejection allows edits. A lost reply can be retried with the same sale ID.
        if ([400, 401, 403, 409].includes(response.status)) saveDraft({ ...pending, submitted: false });
        throw new Error(result.message ?? 'Probeer opnieuw met dezelfde verkoop.');
      }
      if (result.ok !== true) throw new Error('De verkoop kon niet worden bevestigd. Probeer dezelfde verkoop opnieuw.');
      saveDraft();
      setLastSale(result.sale);
      setStatus('Verkoop opgeslagen. De voorraad is bijgewerkt.');
      reload();
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    const [units, decimal = ''] = editor.price.trim().replace(',', '.').split('.');
    if (!/^\d{1,6}([,.]\d{1,2})?$/.test(editor.price.trim())) {
      setActionError('Vul een prijs in met maximaal twee decimalen, bijvoorbeeld 125,50.');
      return;
    }
    setBusy(true);
    setActionError('');
    try {
      await call('seller-pos', post({ action: 'save-item', ...editor, price_cents: Number(units) * 100 + Number(decimal.padEnd(2, '0')) }));
      setEditor(undefined);
      setStatus('Artikel opgeslagen.');
      reload();
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function voidSale(id: string) {
    if (busy) return;
    setBusy(true);
    setActionError('');
    try {
      await call('seller-pos', post({ action: 'void', id }));
      setConfirmVoid(undefined);
      setLastSale(current => current?.id === id ? undefined : current);
      setStatus('Verkoop geannuleerd. De voorraad is teruggezet.');
      reload();
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <div className="seller-pos" data-guide="seller-pos">
    <nav className="pos-tabs" aria-label="Voorraad en kassa onderdelen">
      {tabs.map(name => <button type="button" key={name} aria-pressed={tab === name} disabled={busy} onClick={() => showTab(name)}>{name}</button>)}
    </nav>
    {status && <div className="pos-feedback">
      <p ref={feedback} className="pos-success" role="status">{status}</p>
      {tab === 'Kassa' && lastSale && !draft && <button className="secondary pos-receipt-open" type="button" onClick={() => setReceipt(lastSale)}>
        <Printer size={18} aria-hidden /> Kassabon
      </button>}
    </div>}
    {actionError && <p ref={feedback} className="error" role="alert">{actionError}</p>}
    {loadError && <p role="alert">{loadError} <button type="button" className="text-button" onClick={reload}>Probeer opnieuw</button></p>}

    {tab === 'Voorraad' && editor && <form className="pos-edit" onSubmit={saveItem}>
      <h3>{editor.revision === null ? 'Artikel toevoegen' : 'Artikel bewerken'}</h3>
      <label>Artikelnaam<input required maxLength={100} value={editor.name} onChange={event => setEditor({ ...editor, name: event.target.value })} /></label>
      <div className="pos-fields">
        <label>Prijs per stuk<input required inputMode="decimal" maxLength={9} value={editor.price}
          onChange={event => setEditor({ ...editor, price: event.target.value })} /></label>
        <label>Valuta<select value={editor.currency} onChange={event => setEditor({ ...editor, currency: event.target.value as Currency })}>
          {currencies.map(currency => <option key={currency}>{currency}</option>)}
        </select></label>
      </div>
      <label>Aantal op voorraad<input name="stock" required type="number" min={0} max={99999999} step={1} defaultValue={editor.stock}
        onChange={event => setEditor({ ...editor, stock: event.target.valueAsNumber })} /></label>
      <label className="checkbox"><input type="checkbox" checked={editor.active}
        onChange={event => setEditor({ ...editor, active: event.target.checked })} />Beschikbaar in de kassa</label>
      <button className="primary" disabled={busy}>Artikel opslaan</button>
      <button type="button" className="text-button" disabled={busy} onClick={() => { setEditor(undefined); setActionError(''); reload(); }}>Terug naar voorraad</button>
    </form>}

    {tab !== 'Verkopen' && !editor && <div className={tab === 'Kassa' ? 'pos-workspace is-checkout' : 'pos-workspace'}>
      <section className="pos-catalog" aria-label={tab === 'Kassa' ? 'Artikelen in de kassa' : 'Voorraadartikelen'}>
      {tab === 'Voorraad' && <button className="primary pos-new-item" type="button"
        onClick={() => { setStatus(''); setActionError(''); setEditor(blankItem()); }}>Artikel toevoegen</button>}
      <label className="pos-search">Zoek een artikel<input type="search" value={query} maxLength={100}
        onChange={event => { setQuery(event.target.value); setItems(undefined); setPage(0); }} /></label>
      {!items && !loadError && <p role="status">Artikelen laden…</p>}
      {items && (items.items.length ? (tab === 'Kassa' ? <ul className="pos-product-grid">
        {items.items.map(item => <li key={item.id}>
          <button className="pos-tile" type="button" disabled={!item.stock || busy || draft?.submitted}
            aria-label={item.stock ? 'Voeg ' + item.name + ' toe' : item.name + ' is uitverkocht'} onClick={() => add(item)}>
            <strong>{item.name}</strong>
            <span>{money(item.price_cents, item.currency)}</span>
            <small>{item.stock ? 'Voorraad ' + item.stock : 'Uitverkocht'}</small>
            {item.stock > 0 && <Plus size={17} aria-hidden />}
          </button>
        </li>)}
      </ul> : <ul className="pos-rows">
        {items.items.map(item => <li key={item.id} className="pos-item">
          <div><strong>{item.name}</strong><small>{money(item.price_cents, item.currency)} · Voorraad {item.stock}{!item.active && ' · Uitgeschakeld'}</small></div>
          <button className="secondary" type="button" aria-label={'Bewerk ' + item.name}
            onClick={() => { setStatus(''); setActionError(''); setEditor({ ...item, price: (item.price_cents / 100).toFixed(2).replace('.', ',') }); }}>Bewerk</button>
        </li>)}
      </ul>) : <p>{query ? 'Geen artikelen gevonden.' : tab === 'Kassa' ? 'Voeg eerst artikelen toe via Voorraad.' : 'Je voorraad is leeg.'}</p>)}
      {items && pageButtons(page, items.more, next => { setItems(undefined); setPage(next); })}
      </section>

    {tab === 'Kassa' && draft && <button className="secondary pos-cart-jump" type="button" onClick={() => {
      checkoutForm.current?.focus();
      checkoutForm.current?.scrollIntoView({ block: 'start' });
    }}>Bekijk verkoop · {draft.lines.reduce((count, line) => count + line.quantity, 0)} stuks</button>}
    {tab === 'Kassa' && draft && <form ref={checkoutForm} tabIndex={-1} aria-label="Huidige verkoop" className="pos-cart" onSubmit={checkout}>
      <h3>Huidige verkoop</h3>
      {draft.submitted && <p role="status">De verkoop is nog niet bevestigd. Probeer dezelfde verkoop opnieuw om dubbel boeken te voorkomen.</p>}
      <ul className="pos-rows">
        {draft.lines.map(line => <li key={line.id} className="pos-item pos-cart-item">
          <div><strong>{line.name}</strong><small>{money(line.price_cents, draft.currency)} per stuk</small></div>
          <div className="pos-quantity">
            <button type="button" className="secondary" aria-label={'Minder ' + line.name} disabled={busy || draft.submitted}
              onClick={() => changeQuantity(line.id, line.quantity - 1)}>−</button>
            <span aria-label={'Aantal ' + line.name}>{line.quantity}</span>
            <button type="button" className="secondary" aria-label={'Meer ' + line.name}
              disabled={busy || draft.submitted || line.quantity >= 10000} onClick={() => changeQuantity(line.id, line.quantity + 1)}>+</button>
            {line.quantity > 1 && <button type="button" className="text-button" aria-label={'Verwijder ' + line.name}
              disabled={busy || draft.submitted} onClick={() => changeQuantity(line.id, 0)}>Weg</button>}
          </div>
        </li>)}
      </ul>
      <label>Betaalwijze<select value={draft.payment} disabled={busy || draft.submitted}
        onChange={event => { if (isPosPayment(event.target.value)) saveDraft({ ...draft, payment: event.target.value }); }}>
        {paymentOptions.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      <div className="pos-total"><strong>Totaal</strong><strong>{money(draft.lines.reduce((sum, line) => sum + line.price_cents * line.quantity, 0), draft.currency)}</strong></div>
      <button className="primary pos-checkout" disabled={busy}>{busy ? 'Opslaan…' : draft.submitted ? 'Opnieuw proberen' : 'Verkoop opslaan'}</button>
    </form>}
    {tab === 'Kassa' && !draft && <aside className="pos-cart-empty">
      <h3>Huidige verkoop</h3>
      <p>Tik op een artikel om het toe te voegen.</p>
    </aside>}
    </div>}

    {tab === 'Verkopen' && <>
      <label>Verkoopdatum<input type="date" value={day} max={surinameDay()} min="2000-01-01"
        onChange={event => { if (event.target.value) { setDay(event.target.value); setPage(0); setSales(undefined); setConfirmVoid(undefined); } }} /></label>
      {!sales && !loadError && <p role="status">Verkopen laden…</p>}
      {sales && <>
        {sales.totals.length > 0 && <div className="pos-day">
          <h3>Dagtotaal</h3>
          {currencies.map(currency => {
            const payments = sales.totals.filter(row => row.currency === currency);
            if (!payments.length) return null;
            return <div className="pos-currency" key={currency}>
              <strong>{money(payments.reduce((sum, row) => sum + Number(row.total_cents), 0), currency)}</strong>
              <small>{payments.map(row => posPayments[row.payment] + ' ' + money(row.total_cents, currency)).join(' · ')}</small>
            </div>;
          })}
        </div>}
        {sales.sales.length ? <ul className="pos-rows">
          {sales.sales.map(sale => <li key={sale.id}>
            <details className="pos-sale">
              <summary><span><strong>{money(sale.total_cents, sale.currency)}</strong><small>{salesTime.format(new Date(sale.created_at))} · {posPayments[sale.payment]}{sale.voided_at && ' · Geannuleerd'}</small></span></summary>
              <ul className="pos-sale-lines">{sale.lines.map(line => <li key={line.id}>
                <span>{line.quantity} × {line.name}</span><strong>{money(line.quantity * line.price_cents, sale.currency)}</strong>
              </li>)}</ul>
              <button type="button" className="secondary pos-receipt-open" onClick={() => setReceipt(sale)}>
                <Printer size={18} aria-hidden /> Kassabon
              </button>
              {!sale.voided_at && (confirmVoid === sale.id ? <div className="pos-confirm">
                <p>De artikelen gaan terug op voorraad. De verkoop blijft zichtbaar als geannuleerd.</p>
                <button className="secondary" type="button" disabled={busy} onClick={() => void voidSale(sale.id)}>Bevestig annulering</button>
                <button className="text-button" type="button" disabled={busy} onClick={() => setConfirmVoid(undefined)}>Terug</button>
              </div> : <button type="button" className="text-button pos-void" disabled={busy} onClick={() => {
                setActionError(''); setConfirmVoid(sale.id);
              }}>Verkoop annuleren</button>)}
            </details>
          </li>)}
        </ul> : <p>Geen verkopen op deze datum.</p>}
        {pageButtons(page, sales.more, next => { setSales(undefined); setPage(next); })}
      </>}
    </>}

    {receipt && <PosReceipt key={receipt.id} sale={receipt} businessName={businessName} close={() => setReceipt(undefined)} />}
  </div>;
}
