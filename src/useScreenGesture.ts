import { useRef, type MouseEvent, type TouchEvent } from 'react';

export function setCarouselPivot(slide: HTMLElement) {
  const photo = slide.querySelector<HTMLElement>('.listing-image');
  if (!photo) return;
  let center = photo.offsetHeight / 2;
  // Layout offsets stay stable while the slide is already turning.
  for (let element: HTMLElement | null = photo; element && element !== slide; element = element.offsetParent as HTMLElement | null) {
    center += element.offsetTop;
  }
  slide.style.setProperty('--listing-pivot', `${center}px`);
}

export function useScreenGesture({ refresh, swipe }: {
  refresh?: () => void;
  swipe?: (direction: -1 | 1) => void;
}) {
  const start = useRef<{ x: number; y: number; atTop: boolean } | null>(null);
  const ignoreClickUntil = useRef(0);
  const surface = useRef<HTMLElement | null>(null);
  const canSwipe = useRef(false);
  const swipeLever = useRef<number | null>(null);

  function resetDrag() {
    swipeLever.current = null;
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
      if (canSwipe.current && (swipeLever.current !== null || (Math.abs(x) >= 8 && Math.abs(x) > Math.abs(y) * 1.3))) {
        if (swipeLever.current === null) {
          const slide = element!.querySelector<HTMLElement>('.listing-slide');
          if (!slide || slide.matches('[data-exiting], [data-direction]')) {
            canSwipe.current = false;
            return;
          }
          setCarouselPivot(slide);
          swipeLever.current = Math.max(160, slide.clientWidth / 2);
          element!.setAttribute('data-dragging', '');
        }
        const angle = Math.max(-22, Math.min(22, Math.atan2(x, swipeLever.current) * 180 / Math.PI));
        element!.style.setProperty('--listing-tilt', `${angle}deg`);
        if (event.cancelable) event.preventDefault();
        return;
      }
      if (origin.atTop && window.scrollY <= 1 && event.cancelable && y >= 8 && y > Math.abs(x) * 1.5) {
        event.preventDefault();
      }
    }
    element.addEventListener('touchmove', handleMove, { passive: false });
    cleanup.current = () => element.removeEventListener('touchmove', handleMove);
  }).current;

  return {
    ref: refresh || swipe ? attach : undefined,
    onTouchStart(event: TouchEvent<HTMLElement>) {
      const touch = event.touches[0];
      ignoreClickUntil.current = 0;
      canSwipe.current = !!swipe && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      resetDrag();
      start.current = event.touches.length === 1 &&
        !(event.target instanceof Element && event.target.closest('dialog, input, select, textarea'))
        ? { x: touch.clientX, y: touch.clientY, atTop: window.scrollY <= 1 } : null;
    },
    onTouchCancel() { start.current = null; resetDrag(); },
    onTouchEnd(event: TouchEvent<HTMLElement>) {
      const origin = start.current;
      start.current = null;
      const touch = event.changedTouches[0];
      if (!origin || !touch || event.touches.length || event.changedTouches.length !== 1) {
        resetDrag();
        return;
      }
      const x = touch.clientX - origin.x;
      const y = touch.clientY - origin.y;
      if (refresh && swipeLever.current === null && origin.atTop && window.scrollY <= 1 && y >= 80 && y > Math.abs(x) * 1.5) {
        ignoreClickUntil.current = Date.now() + 350;
        refresh();
      } else if (swipe && Math.abs(x) >= 55 && Math.abs(x) > Math.abs(y) * 1.5) {
        ignoreClickUntil.current = Date.now() + 350;
        swipe(x < 0 ? 1 : -1);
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
