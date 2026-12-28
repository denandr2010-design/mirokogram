import type { ElementRef } from '../../../lib/teact/teact';
import { useEffect } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';

import useLastCallback from '../../../hooks/useLastCallback';

const DIRECTION_SLOP = 8;
const SWITCH_DISTANCE = 56;
const RESISTANCE = 0.25;
const SLIDE_DISTANCE = 90;
const SLIDE_DURATION = 260;
const OUT_EASING = 'cubic-bezier(0.4, 0, 1, 1)';
const IN_EASING = 'cubic-bezier(0.2, 0.9, 0.3, 1)';

/** The track follows the finger sideways and gives its place to the next or the previous one */
export default function useTrackSwipe(
  ref: ElementRef<HTMLElement>, isReady: boolean, canGoNext: boolean, canGoPrev: boolean,
) {
  const { playNextTrack, playPreviousTrack } = getActions();

  const getCanGo = useLastCallback((isForward: boolean) => (isForward ? canGoNext : canGoPrev));
  const go = useLastCallback((isForward: boolean) => {
    if (isForward) playNextTrack({});
    else playPreviousTrack();
  });

  useEffect(() => {
    const element = ref.current;
    if (!element || !isReady) return undefined;
    let startX = 0;
    let startY = 0;
    let shift = 0;
    let isSideways: boolean | undefined;
    let isLeaving = false;

    const build = (x: number) => ({
      transform: `translateX(${x}px)`, opacity: Math.max(0, 1 - Math.abs(x) / (SLIDE_DISTANCE * 2)),
    });

    function handleStart(e: TouchEvent) {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      shift = 0;
      isSideways = e.touches.length > 1 || isLeaving ? false : undefined;
    }

    function handleMove(e: TouchEvent) {
      if (isSideways === false) return;
      const x = e.touches[0].clientX - startX;
      const y = e.touches[0].clientY - startY;
      if (isSideways === undefined) {
        if (Math.max(Math.abs(x), Math.abs(y)) < DIRECTION_SLOP) return;
        isSideways = Math.abs(x) > Math.abs(y);
        if (!isSideways) return;
      }
      if (e.cancelable) e.preventDefault();
      shift = getCanGo(x < 0) ? x : x * RESISTANCE;
      requestMutation(() => Object.assign(element!.style, build(shift)));
    }

    function handleEnd() {
      if (!isSideways) return;
      isSideways = undefined;
      const isForward = shift < 0;
      const from = build(shift);
      requestMutation(() => {
        element!.style.transform = '';
        element!.style.opacity = '';
        if (Math.abs(shift) < SWITCH_DISTANCE || !getCanGo(isForward)) {
          element!.animate([from, build(0)], { duration: SLIDE_DURATION, easing: IN_EASING });
          return;
        }
        isLeaving = true;
        const edge = isForward ? -SLIDE_DISTANCE : SLIDE_DISTANCE;
        const leaving = element!.animate(
          [from, { ...build(edge * 2), opacity: 0 }], { duration: SLIDE_DURATION / 2, easing: OUT_EASING },
        );
        leaving.onfinish = () => {
          isLeaving = false;
          go(isForward);
          element!.animate(
            [{ ...build(-edge), opacity: 0 }, build(0)], { duration: SLIDE_DURATION, easing: IN_EASING },
          );
        };
      });
    }

    element.addEventListener('touchstart', handleStart, { passive: true });
    element.addEventListener('touchmove', handleMove, { passive: false });
    element.addEventListener('touchend', handleEnd);
    element.addEventListener('touchcancel', handleEnd);
    return () => {
      element.removeEventListener('touchstart', handleStart);
      element.removeEventListener('touchmove', handleMove);
      element.removeEventListener('touchend', handleEnd);
      element.removeEventListener('touchcancel', handleEnd);
    };
  }, [ref, isReady]);
}
