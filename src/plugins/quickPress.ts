import { forceOnHeavyAnimationFor } from '../lib/teact/teactn';

// Updates wait for the end of an animation to keep it smooth. What the user has pressed can't wait: a window would open
// only after the menu that it was chosen in has closed, and a chat would close only after it has fully slid in

const ANSWER_TIME = 100;
const PRESS_EVENTS = ['mousedown', 'click', 'keydown'];

export function initQuickPress() {
  PRESS_EVENTS.forEach((name) => {
    document.addEventListener(name, handlePress, { capture: true, passive: true });
  });
  window.addEventListener('popstate', handlePress, true);
}

function handlePress() {
  forceOnHeavyAnimationFor(ANSWER_TIME);
}
