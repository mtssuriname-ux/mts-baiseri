import { EditableCopy, useCopyText } from './SiteCopyEditor';
import { useT } from './Locale';
import type { Listing } from './catalog';

export type TrafficTotals = { visitors: number; views: number };
export const formatCount = new Intl.NumberFormat('nl-SR');

export function ViewedCount({ count }: { count: number }) {
  const viewsLabel = useCopyText('traffic-views');
  return <small className="viewed-count">{formatCount.format(count)} {viewsLabel}</small>;
}

export function ListingViewedCount({ item }: { item: Pick<Listing, 'test' | 'demo' | 'view_count'> }) {
  if (item.test || item.demo || item.view_count === undefined) return null;
  return <ViewedCount count={item.view_count} />;
}

const scopeText = { Website: 'traffic-website', Winkel: 'traffic-shop', 'Openbaar profiel': 'traffic-public-profile' } as const;

export function VisitorCounts({ scope, traffic }: { scope: keyof typeof scopeText; traffic: TrafficTotals }) {
  const t = useT();
  return <span className="visitor-counts" title={t('Unieke browsers zijn een schatting van het aantal bezoekers.')}>
    <strong><EditableCopy id={scopeText[scope]} /> {formatCount.format(traffic.views)} <EditableCopy id="traffic-views" /></strong>
    <span>{formatCount.format(traffic.visitors)} <EditableCopy id={traffic.visitors === 1 ? 'traffic-visitor' : 'traffic-visitors'} /> (<EditableCopy id="traffic-estimated" />)</span>
    <small><EditableCopy id="traffic-period" /></small>
  </span>;
}
