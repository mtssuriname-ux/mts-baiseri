import { Capacitor } from '@capacitor/core';
import { BellRing, Sparkles, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Guide } from './Guide';
import { appRelease, isAppRelease, isNewerVersion } from './appRelease';
import { call } from './client';

const seenKey = 'baiseri:seen-release';

export function ReleaseNotes({ showInstalledNotes, offline }: { showInstalledNotes: boolean; offline: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const summary = useId();
  const [release, setRelease] = useState(appRelease);
  const [displayed, setDisplayed] = useState(appRelease);
  const [acknowledged, setAcknowledged] = useState(() => {
    try { return localStorage.getItem(seenKey) ?? ''; } catch { return ''; }
  });
  const unread = isNewerVersion(release.version, acknowledged);
  const updateAvailable = isNewerVersion(release.version, appRelease.version);
  const shouldAnnounce = unread && (updateAvailable || showInstalledNotes);
  const newer = isNewerVersion(displayed.version, appRelease.version);
  const native = Capacitor.isNativePlatform();

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    let inFlight = false;

    async function check() {
      if (inFlight || document.hidden || !navigator.onLine) return;
      inFlight = true;
      try {
        const latest = await call<unknown>('app-release', { ...options, cache: 'no-store' });
        if (!controller.signal.aborted && isAppRelease(latest)) {
          setRelease(isNewerVersion(latest.version, appRelease.version) ? latest : appRelease);
        }
      } catch {
        // Release information bundled with the app is still available offline.
      } finally {
        inFlight = false;
      }
    }

    void check();
    const timer = window.setInterval(check, 30_000);
    window.addEventListener('focus', check, options);
    window.addEventListener('online', check, options);
    window.addEventListener('pageshow', check, options);
    document.addEventListener('visibilitychange', check, options);
    navigator.serviceWorker?.addEventListener('controllerchange', check, options);
    window.addEventListener('storage', event => {
      if (event.key === seenKey && event.newValue) setAcknowledged(event.newValue);
    }, options);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!shouldAnnounce) return;
    let timer: number;
    function schedule() {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (document.hidden || document.querySelector('dialog[open], [role=dialog][aria-modal=true]')) return;
        setDisplayed(release);
        dialog.current?.showModal();
      }, 650);
    }
    schedule();
    document.addEventListener('visibilitychange', schedule);
    document.addEventListener('close', schedule, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
      document.removeEventListener('close', schedule, true);
    };
  }, [release, shouldAnnounce]);

  function acknowledge() {
    if (isNewerVersion(displayed.version, acknowledged)) {
      setAcknowledged(displayed.version);
      try { localStorage.setItem(seenKey, displayed.version); } catch { /* Storage is optional. */ }
    }
  }

  return <>
    <button type="button" className="top-version"
      aria-label={`Wat is nieuw in SukuFeni${unread || updateAvailable ? ' · nieuwe versie' : ''}`} aria-haspopup="dialog"
      onClick={() => { setDisplayed(release); dialog.current?.showModal(); }}>
      <BellRing size={19} aria-hidden />
      {(unread || updateAvailable) && <span className="top-version-dot" aria-hidden="true" />}
    </button>
    {createPortal(<dialog className="release-notes" ref={dialog} aria-labelledby={heading}
      aria-describedby={summary} data-guide="app-release" onClose={event => { if (event.target === event.currentTarget) acknowledge(); }}>
      <header>
        <Sparkles size={23} aria-hidden />
        <p id={summary}>Versie {displayed.version}</p>
        <button className="release-close" type="button" aria-label="Sluit Wat is nieuw" onClick={() => dialog.current?.close()}><X size={21} aria-hidden /></button>
      </header>
      <h2 id={heading}>Wat is nieuw in SukuFeni?</h2>
      {newer && <p>Versie {displayed.version} is beschikbaar. Je gebruikt nu versie {appRelease.version}.
        {native && ' Werk je Android-app bij zodra de nieuwe APK beschikbaar is.'}
      </p>}
      {newer && !native && offline && <p role="status">Maak verbinding met internet om te vernieuwen.</p>}
      <ul>{displayed.changes.map(change => <li key={change}>{change}</li>)}</ul>
      <footer>
        <Guide screen="app-release" />
        <div className="release-actions">
          <button className={newer && !native ? 'secondary' : 'primary'} type="button" onClick={() => dialog.current?.close()}>
            {newer && !native ? 'Later' : 'Begrepen'}
          </button>
          {newer && !native && <button type="button" className="primary" disabled={offline}
            onClick={() => { acknowledge(); window.location.reload(); }}>Nu vernieuwen</button>}
        </div>
      </footer>
    </dialog>, document.body)}
  </>;
}
