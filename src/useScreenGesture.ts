import { useRef, type MouseEvent, type TouchEvent } from 'react';

export function setCarouselPivot(slide: HTMLElement) {
  const bar = document.querySelector('.bottom');
  const bottom = Math.min(window.innerHeight, bar?.getBoundingClientRect().top ?? window.innerHeight);
  const top = (slide.parentElement ?? slide).getBoundingClientRect().top;
  slide.style.setProperty('--listing-pivot', `${bottom - top}px`);
}

export function useScreenGesture({ refresh, swipe }: {
  refresh?: () => void;
  swipe?: (direction: -1 | 1, releaseAngle: number) => void;
}) {
  const start = useRef<{ x: number; y: number; atTop: boolean } | null>(null);
  const ignoreClickUntil = useRef(0);
  const surface = useRef<HTMLElement | null>(null);
  const canSwipe = useRef(false);
  const dragAngle = useRef(0);

  function resetDrag() {
    dragAngle.current = 0;
    surface.current?.removeAttribute('data-dragging');
    surface.current?.style.removeProperty('--listing-tilt');
  }
  const cleanup = useRef<(() => void) | undefined>(undefined);
  const attach = useRef((element: HTMLElement | null) => {
    cleanup.current?.();
    surface.current = element;
    if (!element) return;
    function handleMove(event: globalThis.TouchEvent) {
      const origin = start.current;
      const touch = event.touches[0];
      if (!origin || event.touches.length !== 1) return;
      const x = touch.clientX - origin.x;
      const y = touch.clientY - origin.y;
      if (canSwipe.current && Math.abs(x) >= 8 && Math.abs(x) > Math.abs(y) * 1.3) {
        const slide = element!.querySelector<HTMLElement>('.listing-slide');
        if (slide && !element!.hasAttribute('data-dragging')) setCarouselPivot(slide);
        // With a bottom pivot, clockwise rotation moves the top edge to the left.
        const pivot = Math.min(innerHeight, document.querySelector('.bottom')?.getBoundingClientRect().top ?? innerHeight);
        const lever = Math.max(160, pivot - origin.y);
        dragAngle.current = Math.max(-24, Math.min(24, -Math.atan2(x, lever) * 180 / Math.PI));
        element!.setAttribute('data-dragging', '');
        element!.style.setProperty('--listing-tilt', `${dragAngle.current}deg`);
      }
      if (origin.atTop && window.scrollY <= 1 && event.cancelable && y >= 8 && y > Math.abs(x) * 1.5) {
        event.preventDefault();
      }
    }
    element.addEventListener('touchmove', handleMove, { passive: false });
    cleanup.current = () => element.removeEventListener('touchmove', handleMove);
  }).current;

  return {
    ref: refresh ? attach : undefined,
    onTouchStart(event: TouchEvent<HTMLElement>) {
      const touch = event.touches[0];
      ignoreClickUntil.current = 0;
      canSwipe.current = !!swipe;
      resetDrag();
      start.current = event.touches.length === 1 &&
        !(event.target instanceof Element && event.target.closest('dialog, input, select, textarea'))
        ? { x: touch.clientX, y: touch.clientY, atTop: window.scrollY <= 1 } : null;
    },
    onTouchCancel() { start.current = null; resetDrag(); },
    onTouchEnd(event: TouchEvent<HTMLElement>) {
      const origin = start.current;
      start.current = null;
      const releaseAngle = dragAngle.current;
      const touch = event.changedTouches[0];
      if (!origin || !touch || event.touches.length || event.changedTouches.length !== 1) {
        resetDrag();
        return;
      }
      const x = touch.clientX - origin.x;
      const y = touch.clientY - origin.y;
      if (refresh && origin.atTop && window.scrollY <= 1 && y >= 80 && y > Math.abs(x) * 1.5) {
        ignoreClickUntil.current = Date.now() + 350;
        refresh();
      } else if (swipe && Math.abs(x) >= 55 && Math.abs(x) > Math.abs(y) * 1.5) {
        ignoreClickUntil.current = Date.now() + 350;
        const direction = x < 0 ? 1 : -1;
        swipe(direction, Math.sign(releaseAngle) === direction ? releaseAngle : 0);
      }
      resetDrag();
    },
    onClickCapture(event: MouseEvent<HTMLElement>) {
      if (event.detail > 0 && Date.now() < ignoreClickUntil.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
}
