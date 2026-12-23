import { CopyAction, EditableCopy, LayoutHandle } from './SiteCopyEditor';
import { ListingViewedCount } from './VisitorCounts';
import { useT } from './Locale';
import { DisplayPrice } from './Pricing';
import { ListingCategoryBadge } from './ListingCategoryBadge';
import { useEffect, useRef, useState, type MouseEvent, type Ref } from 'react';
import { ArrowUpRight, Heart, MapPin, MessageCircle, Tag, UserRound } from 'lucide-react';
import { call, errorText, post } from './client';
import { listingPhoto } from './Discovery';
import type { Listing } from './catalog';

type FeedState = { id: string; own: boolean; saved: boolean };
export type FeedAction = 'message' | 'offer';

export function SearchFeed({ items, userId, signIn, open, selected, selectedRef, grid }: {
  items: Listing[]; userId?: string; signIn?: () => void; open: (item: Listing, action?: FeedAction) => void;
  selected: string | null; selectedRef: Ref<HTMLButtonElement>; grid: boolean;
}) {
  const [states, setStates] = useState<Record<string, FeedState>>({});
  const known = useRef(new Set<string>());
  const ids = items.filter(item => !item.test).map(item => item.id).join(',');

  useEffect(() => {
    known.current.clear();
    setStates({});
  }, [userId]);

  useEffect(() => {
    if (!userId || !ids) return;
    const controller = new AbortController();
    const unknown = ids.split(',').filter(id => !known.current.has(id));
    for (let start = 0; start < unknown.length; start += 24) {
      const batch = unknown.slice(start, start + 24);
      call<FeedState[]>('feed-state', { signal: controller.signal }, { ids: batch.join(',') })
        .then(results => {
          if (controller.signal.aborted) return;
          batch.forEach(id => known.current.add(id));
          setStates(current => ({ ...current, ...Object.fromEntries(results.map(state => [state.id, state])) }));
        }).catch(() => {});
    }
    return () => controller.abort();
  }, [ids, userId]);

  return <div className="site-layout-search-results">
    <LayoutHandle region="search-results" />
    <ul className={grid ? "search-feed search-grid results-enter" : "search-feed results-enter"}>{items.map(item => <li key={item.id}>
    <FeedPost key={userId ?? 'guest'} item={item} userId={userId} signIn={signIn} open={open}
      grid={grid} state={states[item.id]} cardRef={selected === item.id ? selectedRef : undefined} />
    </li>)}</ul>
  </div>;
}

function FeedPost({ item, userId, state, signIn, open, cardRef, grid }: {
  item: Listing; userId?: string; state?: FeedState; signIn?: () => void;
  open: (item: Listing, action?: FeedAction) => void; cardRef?: Ref<HTMLButtonElement>; grid: boolean;
}) {
  const t = useT();
  const tap = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [override, setOverride] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saved = override ?? state?.saved ?? false;
  const favoriteAvailable = !item.test && (!userId || !!(state && !state.own));

  useEffect(() => () => { if (tap.current) clearTimeout(tap.current); }, []);

  async function favorite(next: boolean) {
    if (!userId) { signIn?.(); return; }
    if (!favoriteAvailable || busy || next === saved) return;
    setError('');
    setBusy(true);
    const previous = override;
    setOverride(next);
    try {
      const result = await call<{ saved: boolean }>('saved', post({ id: item.id, kind: 'listing', saved: next }));
      setOverride(result.saved);
    } catch (error) {
      setOverride(previous);
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  function photoClick(event: MouseEvent<HTMLButtonElement>) {
    if (!event.detail || !userId || !favoriteAvailable) { open(item); return; }
    if (tap.current) {
      clearTimeout(tap.current);
      tap.current = null;
      void favorite(true);
      return;
    }
    tap.current = setTimeout(() => { tap.current = null; open(item); }, 300);
  }

  return <article className="feed-post" aria-label={item.title}>
    {!grid && <div className="feed-post-meta">
      <div className="feed-seller"><UserRound aria-hidden /><strong>{item.seller_name || t('Verkoper')}</strong></div>
      <span><MapPin aria-hidden />{item.district}</span><span>{t(item.condition)}</span>
    </div>}
    <div className="feed-post-media">
      <button type="button" className="feed-photo" aria-label={`Open ${item.title}`} onClick={photoClick}>
        <img src={listingPhoto(item)} alt={item.title} loading="lazy" decoding="async" draggable={false} />
      </button>
      {favoriteAvailable && <button className="listing-favorite feed-heart" type="button"
        aria-label={`Favoriet: ${item.title}`} aria-pressed={saved} disabled={busy} onClick={() => void favorite(!saved)}>
        <Heart aria-hidden fill={saved ? 'currentColor' : 'none'} />
      </button>}
    </div>
    <div className="feed-post-body">
      <button type="button" ref={cardRef} className="feed-open" aria-label={`Bekijk ${item.title}`} onClick={() => open(item)}>
        <span><strong>{item.title}</strong><ListingCategoryBadge item={item} /><b><DisplayPrice item={item} /></b>{grid && <small>{item.seller_name || t('Verkoper')} · {item.district} · {t(item.condition)}</small>}<ListingViewedCount item={item} />{(item.demo || item.test) && <small className="fixture-label">{item.demo ? 'Voorbeeld' : 'Testadvertentie'}</small>}</span>
        <ArrowUpRight aria-hidden />
      </button>
      {!grid && !item.test && !item.demo && (!userId || state && !state.own) && <div className="feed-post-actions">
        <CopyAction copyId="listing-feed-message" type="button" className="secondary" onClick={() => open(item, 'message')}><MessageCircle aria-hidden /> <EditableCopy id="listing-feed-message" insideAction /></CopyAction>
        <CopyAction copyId="listing-offer" type="button" className="primary" onClick={() => open(item, 'offer')}><Tag aria-hidden /> <EditableCopy id="listing-offer" insideAction /></CopyAction>
      </div>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  </article>;
}
