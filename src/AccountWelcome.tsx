import { Capacitor } from '@capacitor/core';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Guide } from './Guide';

const seenKey = 'sukufeni:account-welcome-seen';

export function shouldOfferAccountWelcome() {
  const installed = Capacitor.isNativePlatform()
    || matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (!installed) return false;
  try { return localStorage.getItem(seenKey) !== 'yes'; } catch { return true; }
}

export function rememberAccountWelcome() {
  try { localStorage.setItem(seenKey, 'yes'); } catch { /* Dismissal still works for this visit. */ }
}

export function AccountWelcome({ onDone }: {
  onDone: (action: 'register' | 'login' | 'browse') => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const shown = useRef(false);
  const action = useRef<'register' | 'login' | 'browse'>('browse');
  const title = useId();
  const description = useId();

  useEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    function show() {
      if (!modal || shown.current || document.hidden || document.querySelector('dialog[open]')) return;
      shown.current = true;
      modal.showModal();
      modal.querySelector<HTMLButtonElement>('.welcome-register')?.focus();
    }
    // Ignore close events from this modal and wait for any other modal to finish.
    function onOtherClose(event: Event) { if (event.target !== modal) show(); }
    show();
    document.addEventListener('visibilitychange', show);
    document.addEventListener('close', onOtherClose, true);
    return () => {
      document.removeEventListener('visibilitychange', show);
      document.removeEventListener('close', onOtherClose, true);
    };
  }, []);

  function choose(next: typeof action.current) {
    action.current = next;
    dialog.current?.close();
  }

  return createPortal(<dialog ref={dialog} className="account-welcome" data-guide="account-welcome"
    aria-labelledby={title} aria-describedby={description}
    onClose={event => { if (event.target === event.currentTarget) onDone(action.current); }}>
    <header className="account-welcome-header">
      <img alt="" src="/icons/baiseri-mark.svg" />
      <Guide screen="account-welcome" />
    </header>
    <h2 id={title}>Welkom bij SukuFeni</h2>
    <p id={description}>Maak een gratis account om iets te verkopen, berichten te sturen of een zoekvraag te bewaren.</p>
    <div className="account-welcome-actions">
      <button type="button" className="primary welcome-register" onClick={() => choose('register')}>Maak een account</button>
      <button type="button" className="secondary welcome-login" onClick={() => choose('login')}>Ik heb al een account</button>
      <button type="button" className="text-button welcome-browse" onClick={() => choose('browse')}>Eerst rondkijken</button>
    </div>
  </dialog>, document.body);
}
