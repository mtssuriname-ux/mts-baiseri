import { useEffect, useRef, useState, type MouseEvent, type Ref } from 'react';
import { ArrowUpRight, Heart, MapPin, MessageCircle, Tag, UserRound } from 'lucide-react';
import { call, endpoint, errorText, post } from './client';
import type { Listing } from './catalog';

type FeedState = { id: string; own: boolean; saved: boolean };
export type FeedAction = 'message' | 'offer';

export function SearchFeed({ items, userId, signIn, open, selected, selectedRef }: {
  items: Listing[]; userId?: string; signIn?: () => void; open: (item: Listing, action?: FeedAction) => void;
  selected: string | null; selectedRef: Ref<HTMLButtonElement>;
}) {
  const [states, setStates] = useState<FeedState[]>([]);
  const ids = items.map(item => item.id).join(',');

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    call<FeedState[]>('feed-state', { signal: controller.signal }, { ids })
      .then(setStates).catch(() => {});
    return () => controller.abort();
  }, [ids, userId]);

  return <ul className="search-feed results-enter">{items.map(item => <li key={item.id}>
    <FeedPost key={userId ?? 'guest'} item={item} userId={userId} signIn={signIn} open={open}
      state={states.find(state => state.id === item.id)} cardRef={selected === item.id ? selectedRef : undefined} />
  </li>)}</ul>;
}

function FeedPost({ item, userId, state, signIn, open, cardRef }: {
  item: Listing; userId?: string; state?: FeedState; signIn?: () => void;
  open: (item: Listing, action?: FeedAction) => void; cardRef?: Ref<HTMLButtonElement>;
}) {
  const tap = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [override, setOverride] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saved = override ?? state?.saved ?? false;
  const favoriteAvailable = !userId || !!(state && !state.own);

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
    <div className="feed-post-meta">
      <div className="feed-seller"><UserRound aria-hidden /><strong>{item.seller_name || 'Verkoper'}</strong></div>
      <span><MapPin aria-hidden />{item.district}</span><span>{item.condition}</span>
    </div>
    <div className="feed-post-media">
      <button type="button" className="feed-photo" aria-label={`Open ${item.title}`} onClick={photoClick}>
        <img src={endpoint('photo', { id: item.id })} alt={item.title} loading="lazy" draggable={false} />
      </button>
      {favoriteAvailable && <button className="listing-favorite feed-heart" type="button"
        aria-label={`Favoriet: ${item.title}`} aria-pressed={saved} disabled={busy} onClick={() => void favorite(!saved)}>
        <Heart aria-hidden fill={saved ? 'currentColor' : 'none'} />
      </button>}
    </div>
    <div className="feed-post-body">
      <button type="button" ref={cardRef} className="feed-open" aria-label={`Bekijk ${item.title}`} onClick={() => open(item)}>
        <span><strong>{item.title}</strong><b>SRD {Number(item.price).toLocaleString('nl-NL')}</b></span>
        <ArrowUpRight aria-hidden />
      </button>
      {(!userId || state && !state.own) && <div className="feed-post-actions">
        <button type="button" className="secondary" onClick={() => open(item, 'message')}><MessageCircle aria-hidden /> Bericht</button>
        <button type="button" className="primary" onClick={() => open(item, 'offer')}><Tag aria-hidden /> Doe een bod</button>
      </div>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  </article>;
}
