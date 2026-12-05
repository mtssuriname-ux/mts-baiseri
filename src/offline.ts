import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';

export function registerWebWorker() {
  if (Capacitor.isNativePlatform() || !('serviceWorker' in navigator)) return;
  return navigator.serviceWorker.register('/push-worker.js');
}

export function useOffline() {
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return offline;
}
