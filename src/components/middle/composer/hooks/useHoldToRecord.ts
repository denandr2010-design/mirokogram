import type { ElementRef } from '../../../../lib/teact/teact';
import { useEffect, useRef, useState } from '../../../../lib/teact/teact';

import { requestMutation } from '../../../../lib/fasterdom/fasterdom';
import { vibrateShort } from '../../../../util/vibrate';

import useLastCallback from '../../../../hooks/useLastCallback';

const HOLD_DELAY = 180;
const CANCEL_DISTANCE = 110;
const LOCK_DISTANCE = 80;

export type RecordHold = {
  // To the middle of the screen, so to the left when the button is on the right
  isCancelToLeft: boolean;
};

type Touching = {
  x: number;
  y: number;
  isCancelToLeft: boolean;
  timeout?: number;
  isHeld?: boolean;
};

/** A tap switches the mode, and while the button is held the recording goes on, as in the apps of Telegram */
export default function useHoldToRecord({
  ref, isEnabled, onTap, onStart, onSend, onCancel,
}: {
  ref: ElementRef<HTMLButtonElement>;
  isEnabled: boolean;
  onTap: NoneToVoidFunction;
  // Tells whether the recording goes
  onStart: () => boolean;
  onSend: NoneToVoidFunction;
  onCancel: NoneToVoidFunction;
}) {
  const touchingRef = useRef<Touching>();
  const [hold, setHold] = useState<RecordHold | undefined>();

  const showShift = useLastCallback((shift: number) => {
    const button = ref.current;
    if (!button) return;

    requestMutation(() => {
      const { style } = button.parentElement!;
      style.setProperty('--record-hold-shift', `${shift}px`);
      style.setProperty('--record-hold-progress', String(shift / CANCEL_DISTANCE));
    });
  });

  const release = useLastCallback(() => {
    window.clearTimeout(touchingRef.current?.timeout);
    touchingRef.current = undefined;
    setHold(undefined);
  });

  const startHold = useLastCallback(() => {
    const touching = touchingRef.current;
    if (!touching) return;

    if (!onStart()) {
      release();
      return;
    }

    touching.isHeld = true;
    vibrateShort();
    showShift(0);
    setHold({ isCancelToLeft: touching.isCancelToLeft });
  });

  const handleTouchStart = useLastCallback((e: TouchEvent) => {
    // Keeps the click, the long tap menu and the gestures of the chat away
    e.preventDefault();
    e.stopPropagation();
    if (touchingRef.current || e.targetTouches.length > 1) return;

    const { clientX, clientY } = e.targetTouches[0];
    touchingRef.current = {
      x: clientX,
      y: clientY,
      isCancelToLeft: clientX > window.innerWidth / 2,
      timeout: window.setTimeout(startHold, HOLD_DELAY),
    };
  });

  const handleTouchMove = useLastCallback((e: TouchEvent) => {
    const touching = touchingRef.current;
    if (!touching) return;

    e.preventDefault();
    e.stopPropagation();
    if (!touching.isHeld) return;

    const { clientX, clientY } = e.targetTouches[0];
    const shift = Math.max(0, touching.isCancelToLeft ? touching.x - clientX : clientX - touching.x);
    const lift = touching.y - clientY;
    if (shift >= CANCEL_DISTANCE) {
      release();
      vibrateShort();
      onCancel();
    } else if (lift >= LOCK_DISTANCE && lift > shift) {
      release();
      vibrateShort();
    } else {
      showShift(shift);
    }
  });

  const handleTouchEnd = useLastCallback((e: TouchEvent) => {
    const touching = touchingRef.current;
    if (!touching) return;

    e.stopPropagation();
    release();
    if (touching.isHeld) {
      onSend();
    } else {
      onTap();
    }
  });

  useEffect(() => {
    const button = ref.current;
    if (!button || !isEnabled) return undefined;

    button.addEventListener('touchstart', handleTouchStart, { passive: false });
    return () => button.removeEventListener('touchstart', handleTouchStart);
  }, [ref, isEnabled, handleTouchStart]);

  // The button leaves the record mode once the recording starts, while the finger is still on it
  useEffect(() => {
    const button = ref.current;
    if (!button) return undefined;

    button.addEventListener('touchmove', handleTouchMove, { passive: false });
    button.addEventListener('touchend', handleTouchEnd);
    // The question about the microphone takes the touch away, and the recording goes on without the finger
    button.addEventListener('touchcancel', release);
    return () => {
      button.removeEventListener('touchmove', handleTouchMove);
      button.removeEventListener('touchend', handleTouchEnd);
      button.removeEventListener('touchcancel', release);
      window.clearTimeout(touchingRef.current?.timeout);
    };
  }, [ref, handleTouchMove, handleTouchEnd, release]);

  return hold;
}
