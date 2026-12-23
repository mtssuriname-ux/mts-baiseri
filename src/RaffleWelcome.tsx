import { ChevronRight, X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Guide } from './Guide';
import { raffleCode, rafflePath } from './raffle';

const seenKey = 'sukufeni:raffle-poster:' + raffleCode;

export function shouldOfferRafflePoster() {
  try { return localStorage.getItem(seenKey) !== 'yes'; }
  catch { return true; }
}

export function RaffleWelcome({ onDone, preview = false }: {
  onDone: (action: 'open' | 'dismiss') => void; preview?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const shown = useRef(false);
  const title = useId();

  useEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    function show() {
      if (!modal || shown.current || document.hidden || document.querySelector('dialog[open]')) return;
      modal.showModal();
      shown.current = true;
      try { localStorage.setItem(seenKey,'yes'); } catch { /* Dismissal still works for this visit. */ }
    }
    function onOtherClose(event: Event) { if (event.target !== modal) show(); }
    show();
    document.addEventListener('visibilitychange', show);
    document.addEventListener('close', onOtherClose, true);
    return () => {
      document.removeEventListener('visibilitychange', show);
      document.removeEventListener('close', onOtherClose, true);
    };
  }, []);

  return createPortal(<dialog ref={dialog} className="raffle-welcome" aria-labelledby={title} data-guide="kerstloting-welkom"
    onClose={event => {
      if (event.target === event.currentTarget) onDone(event.currentTarget.returnValue === 'open' ? 'open' : 'dismiss');
    }}>
    <header className="raffle-welcome-header">
      <h2 id={title}>SukuFeni Kerstloting</h2>
      <Guide screen="kerstloting-welkom" />
      <button type="button" className="raffle-welcome-close" aria-label="Sluit kerstloting"
        onClick={()=>dialog.current?.close('dismiss')} autoFocus><X aria-hidden /></button>
    </header>
    <a className="raffle-welcome-open" href={rafflePath+(preview?'?preview=1':'')} onClick={event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      dialog.current?.close('open');
    }}>
      <img src="/promo/kerst/kerstloting-poster.webp" width="1122" height="1402"
        alt="Win SRD 500 of een van vijf belkaarten van SRD 50. Doe mee tot en met 31 december. Winnaars op 3 januari." />
      <span>Bekijk de actie <ChevronRight aria-hidden /></span>
    </a>
  </dialog>, document.body);
}
