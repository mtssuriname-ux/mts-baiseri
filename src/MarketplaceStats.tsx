import { useEffect, useState } from 'react';
import { useExchangeRate } from './Pricing';
import { Pause, Play } from 'lucide-react';
import { call } from './client';

type Counts = { registeredUsers: number; availableListings: number };

const formatCount = new Intl.NumberFormat('nl-SR');

export function MarketplaceStats() {
  const rate = useExchangeRate();
  const [counts, setCounts] = useState<Counts>();
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;

    async function refresh() {
      if (busy || document.hidden || !navigator.onLine) return;
      busy = true;
      try {
        const result = await call<Counts>('marketplace-stats', { signal: controller.signal });
        if (!controller.signal.aborted) setCounts(result);
      } catch {
        // Keep the last available counts during a connection interruption.
      } finally {
        busy = false;
      }
    }

    const options = { signal: controller.signal };
    void refresh();
    window.addEventListener('online', refresh, options);
    document.addEventListener('visibilitychange', refresh, options);
    const timer = window.setInterval(refresh, 120_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, []);

  if (!counts && !rate) return null;

  const metrics = <>
    {rate && <span><strong>Wisselkoers</strong> {rate.label}</span>}
    {counts && <>
    <span><strong>Geregistreerde gebruikers</strong> {formatCount.format(counts.registeredUsers)}</span>
    <span><strong>Beschikbare advertenties</strong> {formatCount.format(counts.availableListings)}</span>
    </>}
  </>;

  return <section className="market-stats" aria-label="SukuFeni in cijfers">
    <div className="market-stats-inner" data-paused={paused}>
      <div className="market-stats-window" tabIndex={0} role="group" aria-label="Marktplaatsstatistieken">
        <div className="market-stats-track">
          <div className="market-stats-group">{metrics}</div>
          <div className="market-stats-group" aria-hidden="true">{metrics}</div>
        </div>
      </div>
      <button type="button" aria-label={paused ? 'Statistiekbalk laten bewegen' : 'Statistiekbalk pauzeren'} onClick={() => setPaused(value => !value)}>
        {paused ? <Play size={17} aria-hidden /> : <Pause size={17} aria-hidden />}
      </button>
    </div>
  </section>;
}
