import { IS_IOS } from '../util/browser/windowEnvironment';

// iOS offers to undo typing when a phone is shaken, long after the text is sent. A page can't turn that off, but the
// offer comes only while there is something to undo, and WebKit forgets it all whenever a frame leaves the page.

const TYPING_PAUSE = 1000;

let timer: number | undefined;
let isDirty = false;

export function initShakeUndo() {
  if (!IS_IOS) return;
  document.addEventListener('input', (e) => {
    isDirty = true;
    // An unfinished syllable needs its history
    schedule((e).isComposing);
  }, { passive: true, capture: true });
  document.addEventListener('compositionend', () => schedule(), { passive: true, capture: true });
  document.addEventListener('focusout', () => schedule(), { passive: true, capture: true });
}

function schedule(isComposing?: boolean) {
  window.clearTimeout(timer);
  if (isDirty && !isComposing) timer = window.setTimeout(clearUndoHistory, TYPING_PAUSE);
}

function clearUndoHistory() {
  isDirty = false;
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.setAttribute('aria-hidden', 'true');
  document.body.appendChild(frame);
  frame.remove();
}
