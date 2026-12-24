import { EditableCopy, useCopyMode } from './SiteCopyEditor';
import { VisitorCounts, type TrafficTotals } from './VisitorCounts';
import { useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { call } from './client';

type Counts = { registeredUsers: number; availableListings: number; traffic?: TrafficTotals };

const formatCount = new Intl.NumberFormat('nl-SR');

export function MarketplaceStats() {
  const [counts, setCounts] = useState<Counts>();
  const editing = useCopyMode();
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let request: AbortController | undefined;

    async function refresh() {
      if (document.hidden || !navigator.onLine) return;
      request?.abort();
      request = new AbortController();
      const signal = request.signal;
      try {
        const result = await call<Counts>('marketplace-stats', { signal, cache: 'no-store' });
        if (!signal.aborted) setCounts(result);
      } catch {
        // Keep the last available counts during a connection interruption.
      }
    }

    const options = { signal: controller.signal };
    void refresh();
    window.addEventListener('online', refresh, options);
    document.addEventListener('visibilitychange', refresh, options);
    window.addEventListener('sukufeni:account-registered', refresh, options);
    const timer = window.setInterval(refresh, 30_000);
    return () => {
      controller.abort();
      request?.abort();
      window.clearInterval(timer);
    };
  }, []);

  if (!counts) return null;

  const metrics = <>
    <span><strong><EditableCopy id="stats-users" /></strong> {formatCount.format(counts.registeredUsers)}</span>
    <span><strong><EditableCopy id="stats-listings" /></strong> {formatCount.format(counts.availableListings)}</span>
  </>;

  return <section className="market-stats" aria-label="SukuFeni in cijfers">
    {counts.traffic && <VisitorCounts scope="Website" traffic={counts.traffic} />}
    <div className="market-stats-inner" data-paused={paused || editing}>
      <div className="market-stats-window" tabIndex={0} role="group" aria-label="Marktplaatsstatistieken">
        <div className="market-stats-track">
          <div className="market-stats-group">{metrics}</div>
          {!editing && <div className="market-stats-group" aria-hidden="true">{metrics}</div>}
        </div>
      </div>
      <button type="button" aria-label={paused ? 'Statistiekbalk laten bewegen' : 'Statistiekbalk pauzeren'} onClick={() => setPaused(value => !value)}>
        {paused ? <Play size={17} aria-hidden /> : <Pause size={17} aria-hidden />}
      </button>
    </div>
  </section>;
}
