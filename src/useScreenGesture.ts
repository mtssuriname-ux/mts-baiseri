import { useRef, type MouseEvent, type TouchEvent } from 'react';

export function useScreenGesture({ refresh, swipe }: {
  refresh?: () => void;
  swipe?: (direction: -1 | 1) => void;
}) {
  const start = useRef<{ x: number; y: number; atTop: boolean } | null>(null);
  const ignoreClickUntil = useRef(0);
  const cleanup = useRef<(() => void) | undefined>(undefined);
  const attach = useRef((element: HTMLElement | null) => {
    cleanup.current?.();
    if (!element) return;
    function handleMove(event: globalThis.TouchEvent) {
      const origin = start.current;
      const touch = event.touches[0];
      if (!origin?.atTop || event.touches.length !== 1 || window.scrollY > 1) return;
      const y = touch.clientY - origin.y;
      if (event.cancelable && y >= 8 && y > Math.abs(touch.clientX - origin.x) * 1.5) event.preventDefault();
    }
    element.addEventListener('touchmove', handleMove, { passive: false });
    cleanup.current = () => element.removeEventListener('touchmove', handleMove);
  }).current;

  return {
    ref: refresh ? attach : undefined,
    onTouchStart(event: TouchEvent<HTMLElement>) {
      const touch = event.touches[0];
      ignoreClickUntil.current = 0;
      start.current = event.touches.length === 1 &&
        !(event.target instanceof Element && event.target.closest('dialog, input, select, textarea'))
        ? { x: touch.clientX, y: touch.clientY, atTop: window.scrollY <= 1 } : null;
    },
    onTouchCancel() { start.current = null; },
    onTouchEnd(event: TouchEvent<HTMLElement>) {
      const origin = start.current;
      start.current = null;
      const touch = event.changedTouches[0];
      if (!origin || !touch || event.touches.length || event.changedTouches.length !== 1) return;
      const x = touch.clientX - origin.x;
      const y = touch.clientY - origin.y;
      if (refresh && origin.atTop && window.scrollY <= 1 && y >= 80 && y > Math.abs(x) * 1.5) {
        ignoreClickUntil.current = Date.now() + 350;
        refresh();
      } else if (swipe && Math.abs(x) >= 55 && Math.abs(x) > Math.abs(y) * 1.5) {
        ignoreClickUntil.current = Date.now() + 350;
        swipe(x < 0 ? 1 : -1);
      }
    },
    onClickCapture(event: MouseEvent<HTMLElement>) {
      if (event.detail > 0 && Date.now() < ignoreClickUntil.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
}
