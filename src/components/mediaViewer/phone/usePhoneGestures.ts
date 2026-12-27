import type { ElementRef } from '../../../lib/teact/teact';
import { useEffect } from '../../../lib/teact/teact';

import { IS_IOS } from '../../../util/browser/windowEnvironment';

import useLastCallback from '../../../hooks/useLastCallback';

// Taps belong to the player: it cancels the clicks that would follow, or the viewer would zoom in or change the slide.
// Swipes and pinches are left to the viewer

export type TapSide = -1 | 0 | 1;

const MOVE_THRESHOLD = 10;
const HOLD_DELAY = 450;
const DOUBLE_TAP_DELAY = 280;
// Taps go on adding up for a while after a double one
const SERIES_DELAY = 600;
const SIDE_SHARE = 0.36;
const EDGE = 20;

export default function usePhoneGestures({
  rootRef, isRotated, onTap, onSideTaps, onHold,
}: {
  rootRef: ElementRef<HTMLElement>;
  isRotated: boolean;
  onTap: NoneToVoidFunction;
  onSideTaps: (side: TapSide) => void;
  /** Tells whether there is anything to hold */
  onHold: (isHeld: boolean) => boolean;
}) {
  const handleTap = useLastCallback(onTap);
  const handleSideTaps = useLastCallback(onSideTaps);
  const handleHold = useLastCallback(onHold);
  const getIsRotated = useLastCallback(() => isRotated);

  useEffect(() => {
    const root = rootRef.current!;
    let start: { x: number; y: number } | undefined;
    let holdTimer: number | undefined;
    let tapTimer: number | undefined;
    let isHeld = false;
    let lastTap: { time: number; side: TapSide; isSeries: boolean } | undefined;

    function getSide({ x, y }: { x: number; y: number }): TapSide {
      const rect = root.getBoundingClientRect();
      const share = getIsRotated() ? (y - rect.top) / rect.height : (x - rect.left) / rect.width;
      return share < SIDE_SHARE ? -1 : share > 1 - SIDE_SHARE ? 1 : 0;
    }

    function release() {
      window.clearTimeout(holdTimer);
      start = undefined;
      if (!isHeld) return;
      isHeld = false;
      handleHold(false);
    }

    function handleStart(e: TouchEvent) {
      release();
      const touch = e.touches[0];
      const isOnControls = (e.target as Element).closest('.phone-video-controls');
      if (e.touches.length > 1 || isOnControls) return;
      // Swiping back starts there
      if (IS_IOS && !getIsRotated() && touch.pageX < EDGE) return;

      start = { x: touch.pageX, y: touch.pageY };
      holdTimer = window.setTimeout(() => {
        isHeld = handleHold(true);
        if (isHeld) lastTap = undefined;
      }, HOLD_DELAY);
    }

    function handleMove(e: TouchEvent) {
      if (isHeld) {
        e.stopPropagation();
        return;
      }
      const { pageX, pageY } = e.touches[0];
      if (start && Math.hypot(pageX - start.x, pageY - start.y) > MOVE_THRESHOLD) release();
    }

    function handleEnd(e: TouchEvent) {
      if (isHeld) {
        e.preventDefault();
        release();
        return;
      }
      if (!start) return;

      const side = getSide(start);
      release();
      e.preventDefault();
      if (!side) {
        lastTap = undefined;
        handleTap();
        return;
      }

      const time = Date.now();
      const delay = lastTap?.isSeries ? SERIES_DELAY : DOUBLE_TAP_DELAY;
      const isRepeated = lastTap?.side === side && time - lastTap.time < delay;
      window.clearTimeout(tapTimer);
      lastTap = { time, side, isSeries: isRepeated };
      if (isRepeated) {
        handleSideTaps(side);
      } else {
        tapTimer = window.setTimeout(handleTap, DOUBLE_TAP_DELAY);
      }
    }

    root.addEventListener('touchstart', handleStart, { passive: true });
    root.addEventListener('touchmove', handleMove, { passive: true, capture: true });
    root.addEventListener('touchend', handleEnd);
    root.addEventListener('touchcancel', release);

    return () => {
      release();
      window.clearTimeout(tapTimer);
      root.removeEventListener('touchstart', handleStart);
      root.removeEventListener('touchmove', handleMove, { capture: true });
      root.removeEventListener('touchend', handleEnd);
      root.removeEventListener('touchcancel', release);
    };
  }, [rootRef]);
}
