import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Minus, Plus, X } from 'lucide-react';

type Carousel = { index: number; total: number; move: (direction: -1 | 1) => void };
const levels = [1, 1.5, 2, 3];

export function ListingPhoto({ src, title, carousel, favorite }: {
  src: string; title: string; carousel?: Carousel; favorite?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const [level, setLevel] = useState(0);
  const scale = levels[level];

  useLayoutEffect(() => {
    const area = scroll.current;
    if (dialog.current?.open && area) {
      area.scrollLeft = (area.scrollWidth - area.clientWidth) / 2;
      area.scrollTop = (area.scrollHeight - area.clientHeight) / 2;
    }
  }, [scale]);

  function pointerDown(event: PointerEvent<HTMLButtonElement>) {
    swiped.current = false;
    if (!carousel || !event.isPrimary || event.pointerType === 'mouse') return;
    start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function pointerUp(event: PointerEvent<HTMLButtonElement>) {
    const origin = start.current;
    start.current = null;
    if (!carousel || origin?.id !== event.pointerId) return;
    const x = event.clientX - origin.x;
    const y = event.clientY - origin.y;
    if (Math.abs(x) < 44 || Math.abs(x) < Math.abs(y) * 1.3) return;
    swiped.current = true;
    // Keep the old photo mounted until the gesture's click has passed.
    const direction = x < 0 ? 1 : -1;
    window.setTimeout(() => {
      if (opener.current?.isConnected) carousel.move(direction);
    }, 0);
  }

  return <div className="listing-media">
    <div className="listing-hero">
      <button ref={opener} className="listing-photo-open" type="button" aria-label="Foto vergroten"
        onPointerDown={pointerDown} onPointerUp={pointerUp} onPointerCancel={() => { start.current = null; }}
        onClick={event => {
          if (swiped.current && event.detail > 0) { swiped.current = false; return; }
          setLevel(0);
          dialog.current?.showModal();
        }}>
        <img className="listing-image" src={src} alt={title} draggable={false} />
        <span className="photo-expand" aria-hidden><Maximize2 /></span>
      </button>
      {favorite}
    </div>
    {carousel && <div className="listing-carousel-nav" aria-label="Bladeren door zoekresultaten">
      <button className="secondary" type="button" aria-label="Vorige advertentie" disabled={carousel.index === 0}
        onClick={() => carousel.move(-1)}><ChevronLeft aria-hidden /></button>
      <span aria-live="polite">{carousel.index + 1} van {carousel.total}</span>
      <button className="secondary" type="button" aria-label="Volgende advertentie" disabled={carousel.index + 1 === carousel.total}
        onClick={() => carousel.move(1)}><ChevronRight aria-hidden /></button>
    </div>}
    <dialog ref={dialog} className="listing-photo-dialog" aria-label={`Foto van ${title}`}
      onClose={() => opener.current?.focus()}>
      <div className="photo-viewer-controls">
        <button type="button" aria-label="Uitzoomen" disabled={level === 0} onClick={() => setLevel(value => value - 1)}><Minus aria-hidden /></button>
        <span aria-live="polite">{Math.round(scale * 100)}%</span>
        <button type="button" aria-label="Inzoomen" disabled={level === levels.length - 1} onClick={() => setLevel(value => value + 1)}><Plus aria-hidden /></button>
        <button type="button" aria-label="Foto sluiten" autoFocus onClick={() => dialog.current?.close()}><X aria-hidden /></button>
      </div>
      <div ref={scroll} className="photo-viewer-scroll" tabIndex={0} aria-label="Vergrote foto">
        <div style={{ width: `${scale * 100}%`, height: `${scale * 100}%` }}><img src={src} alt={title} loading="lazy" /></div>
      </div>
    </dialog>
  </div>;
}
