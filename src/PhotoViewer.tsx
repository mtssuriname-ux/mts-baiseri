import { Minus, Plus, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Guide } from './Guide';

const levels = [1, 1.5, 2, 3];

export function usePhotoViewer() {
  const dialog = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement>(null);
  const [photo, setPhoto] = useState<{ src: string; title: string }>();
  const [level, setLevel] = useState(0);
  const scale = levels[level];

  useLayoutEffect(() => {
    if (photo && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [photo]);

  useLayoutEffect(() => {
    const area = scroll.current;
    if (area) {
      area.scrollLeft = (area.scrollWidth - area.clientWidth) / 2;
      area.scrollTop = (area.scrollHeight - area.clientHeight) / 2;
    }
  }, [photo, scale]);

  function open(src: string, title: string, trigger: HTMLElement) {
    opener.current = trigger;
    setLevel(0);
    setPhoto({ src, title });
  }

  return { open, viewer: photo ? (
    <dialog ref={dialog} className="listing-photo-dialog" aria-label={photo.title}
      onClose={() => { setPhoto(undefined); opener.current?.focus({ preventScroll: true }); }}>
      <div className="photo-viewer-controls">
        <Guide screen="photo"/>
        <button type="button" aria-label="Uitzoomen" disabled={level === 0} onClick={() => setLevel(value => value - 1)}><Minus aria-hidden /></button>
        <span aria-live="polite">{Math.round(scale * 100)}%</span>
        <button type="button" aria-label="Inzoomen" disabled={level === levels.length - 1} onClick={() => setLevel(value => value + 1)}><Plus aria-hidden /></button>
        <button type="button" aria-label="Foto sluiten" autoFocus onClick={() => dialog.current?.close()}><X aria-hidden /></button>
      </div>
      <div ref={scroll} className="photo-viewer-scroll" tabIndex={0} aria-label="Vergrote foto">
        <div style={{ width: `${scale * 100}%`, height: `${scale * 100}%` }}><img src={photo.src} alt={photo.title} loading="lazy" /></div>
      </div>
    </dialog>
  ) : null };
}
