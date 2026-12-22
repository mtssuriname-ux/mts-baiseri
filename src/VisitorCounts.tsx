import { useT } from './Locale';
import type { Listing } from './catalog';

export type TrafficTotals = { visitors: number; views: number };
export const formatCount = new Intl.NumberFormat('nl-SR');

export function ViewedCount({ count }: { count: number }) {
  const t = useT();
  return <small className="viewed-count">{formatCount.format(count)} {t('keer bekeken')}</small>;
}

export function ListingViewedCount({ item }: { item: Pick<Listing, 'test' | 'demo' | 'view_count'> }) {
  if (item.test || item.demo || item.view_count === undefined) return null;
  return <ViewedCount count={item.view_count} />;
}

export function VisitorCounts({ scope, traffic }: { scope: 'Website' | 'Winkel' | 'Openbaar profiel'; traffic: TrafficTotals }) {
  const t = useT();
  return <span className="visitor-counts" title={t('Unieke browsers zijn een schatting van het aantal bezoekers.')}>
    <strong>{t(scope)} {formatCount.format(traffic.views)} {t('keer bekeken')}</strong>
    <span>{formatCount.format(traffic.visitors)} {t(traffic.visitors === 1 ? 'bezoeker' : 'bezoekers')} ({t('geschat')})</span>
    <small>{t('Afgelopen 30 dagen')}</small>
  </span>;
}
