import { Capacitor, registerPlugin } from '@capacitor/core';
import { Printer, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Guide } from './Guide';
import { errorText } from './client';
import { posPayments, type PosSale } from './pos';

const printer = registerPlugin<{ print(data: { html: string; heightMm: number }): Promise<void> }>('ReceiptPrint');
const number = new Intl.NumberFormat('nl-SR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const receiptDate = new Intl.DateTimeFormat('nl-SR', {
  timeZone: 'America/Paramaribo', dateStyle: 'short', timeStyle: 'short',
});
const amount = (cents: number | string) => number.format(Number(cents) / 100);
const replacements: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value: string) => value.replace(/[&<>"']/g, character => replacements[character]);

function receiptDocument(sale: PosSale, businessName: string, heightMm?: number) {
  const lines = sale.lines.map(line => `<section class="item">
    <strong>${escape(line.name)}</strong>
    <div class="row"><span>${line.quantity} × ${amount(line.price_cents)}</span><span>${amount(line.quantity * line.price_cents)}</span></div>
  </section>`).join('');
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <title>Kassabon</title><style>
    @page { size: 58mm ${heightMm ? heightMm + 'mm' : '180mm'}; margin: 0; }
    html, body { margin: 0; color: #000; background: #fff; }
    body { font: 9pt/1.3 Arial, sans-serif; }
    main { box-sizing: border-box; width: 58mm; max-width: 100%; padding: 3mm 5mm; overflow-wrap: anywhere; }
    header { text-align: center; margin-bottom: 2mm; }
    h1 { font-size: 11pt; line-height: 1.2; margin: 0 0 1mm; }
    p { margin: 0; }
    .reference { font-size: 7pt; }
    .items { border-block: 1px dashed #000; padding: 1mm 0; }
    .item { margin: 1mm 0; break-inside: avoid; }
    .row { display: flex; justify-content: space-between; gap: 1mm; }
    .row > :last-child { flex: none; }
    .totals { margin-top: 2mm; break-inside: avoid; }
    .total { font-weight: 700; font-size: 10pt; margin-bottom: 1mm; }
    .voided { font-weight: 700; margin: 1mm 0; }
  </style></head><body><main>
    <header>
      <h1>${escape(businessName)}</h1>
      <p>Kassabon · ${sale.currency}</p>
      ${sale.voided_at ? '<p class="voided">GEANNULEERD</p>' : ''}
      <p>${receiptDate.format(new Date(sale.created_at))}</p>
      <p class="reference">Bon ${escape(sale.id)}</p>
    </header>
    <div class="items">${lines}</div>
    <div class="totals">
      <div class="row total"><span>Totaal</span><span>${sale.currency} ${amount(sale.total_cents)}</span></div>
      ${sale.payments?.length
        ? sale.payments.map(part => `<div class="row"><span>${posPayments[part.payment]}</span><span>${amount(part.amount_cents)}</span></div>`).join('')
        : `<div class="row"><span>Betaalwijze</span><span>${posPayments[sale.payment]}</span></div>`}
    </div>
  </main></body></html>`;
}

export function PosReceipt({ sale, businessName, fresh, cashChange, close }: {
  sale: PosSale; businessName: string; fresh?: boolean; cashChange?: string; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLIFrameElement>(null);
  const heading = useId();
  const [heightMm, setHeightMm] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const html = receiptDocument(sale, businessName);

  useEffect(() => { dialog.current?.showModal(); }, []);

  function measure() {
    const doc = preview.current?.contentDocument;
    const contents = doc?.querySelector('main');
    if (!doc || !contents) return;
    const height = Math.ceil(contents.getBoundingClientRect().height * 25.4 / 96) + 2;
    const style = doc.createElement('style');
    style.textContent = `@page { size: 58mm ${height}mm; margin: 0; }`;
    doc.head.append(style);
    setHeightMm(height);
  }

  function finish() { dialog.current?.close(); }

  async function print() {
    if (!heightMm) return;
    setError('');
    setBusy(true);
    try {
      if (Capacitor.getPlatform() === 'android') {
        await printer.print({ html: receiptDocument(sale, businessName, heightMm), heightMm });
        if (fresh) dialog.current?.close();
      } else {
        const frame = preview.current?.contentWindow;
        if (!frame) throw new Error('Het bonvoorbeeld is nog niet geladen.');
        if (fresh) frame.addEventListener('afterprint', finish, { once: true });
        try { frame.print(); }
        catch (error) { frame.removeEventListener('afterprint', finish); throw error; }
      }
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="storefront-category-sheet pos-receipt-sheet" data-guide="pos-receipt"
    aria-labelledby={heading} onClose={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="storefront-category-header">
      <h2 id={heading}>Kassabon · 58 mm</h2>
      <Guide screen="pos-receipt" />
      <button type="button" className="secondary storefront-category-close" aria-label="Sluit kassabon" onClick={() => dialog.current?.close()}>
        <X aria-hidden />
      </button>
    </div>
    {cashChange && <p className="pos-change" role="status"><strong>Wisselgeld terug</strong><strong>{cashChange}</strong></p>}
    <iframe ref={preview} title="Voorbeeld kassabon" srcDoc={html} sandbox="allow-same-origin allow-modals" onLoad={measure}
      style={{ height: heightMm ? `min(${heightMm}mm, 51dvh)` : undefined }} />
    <div className="pos-receipt-actions">
      <p className="pos-print-hint">Kies in het afdrukvenster papier van 58 mm. Gebruik 100% schaal en zet kop- en voetteksten uit als die opties beschikbaar zijn.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary pos-print" type="button" onClick={() => void print()} disabled={!heightMm || busy}>
        <Printer size={20} aria-hidden /> Kassabon afdrukken
      </button>
      {fresh && <button className="secondary pos-next-sale" type="button" onClick={() => dialog.current?.close()}>
        Nieuwe verkoop
      </button>}
    </div>
  </dialog>;
}
