import { useEffect, useRef } from 'react';
import { endpoint, post } from './client';

const key = 'sukufeni:site-visitor';
const maxAge = 30 * 24 * 60 * 60 * 1000;

function getVisitor() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (typeof saved?.id === 'string' && typeof saved.expires === 'number' && saved.expires > Date.now()) return saved.id;
    const id = crypto.randomUUID();
    localStorage.setItem(key, JSON.stringify({ id, expires: Date.now() + maxAge }));
    return id;
  } catch {
    return undefined;
  }
}

export function allowsTrafficMeasurement() {
  return navigator.doNotTrack !== '1' && !(navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl;
}

export function useSiteTraffic(screen: string | null, shop?: string) {
  const recorded = useRef<string>(undefined);
  useEffect(() => {
    if (!screen) { recorded.current = undefined; return; }
    function record() {
      if (!screen || recorded.current === screen || document.hidden || !navigator.onLine ||
          !allowsTrafficMeasurement()) return;
      recorded.current = screen;
      const visitor = getVisitor();
      if (!visitor) return;
      void fetch(endpoint('site-view'), { ...post({ visitor, shop }), credentials: 'omit', keepalive: true }).catch(() => {});
    }
    record();
    document.addEventListener('visibilitychange', record);
    window.addEventListener('online', record);
    return () => {
      document.removeEventListener('visibilitychange', record);
      window.removeEventListener('online', record);
    };
  }, [screen, shop]);
}
