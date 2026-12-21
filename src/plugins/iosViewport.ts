import { requestMutation } from '../lib/fasterdom/fasterdom';
import { IS_IOS } from '../util/browser/windowEnvironment';

// iOS does not resize the page for its keyboard: it moves the whole page up, header included, and shows bare background
// below. Here the page is moved back, and the chat alone gives way to the keyboard over a full-height wallpaper.

const KEYBOARD_MIN_HEIGHT = 150;
const FOCUS_CHECK_DELAY = 900;

let wasKeyboardOpen = false;
let focusTimer: number | undefined;

export function initIosViewport() {
  const { visualViewport } = window;
  if (!IS_IOS || !visualViewport) return;

  visualViewport.addEventListener('resize', update);
  visualViewport.addEventListener('scroll', update);
  document.addEventListener('focusin', () => {
    window.clearTimeout(focusTimer);
    focusTimer = window.setTimeout(dropIdleFocus, FOCUS_CHECK_DELAY);
  });
  update();
}

function getKeyboardHeight() {
  const { visualViewport } = window;
  // A zoomed page is smaller for another reason
  if (!visualViewport || visualViewport.scale > 1.01) return 0;
  return Math.max(0, Math.round(document.documentElement.clientHeight - visualViewport.height));
}

function update() {
  const keyboardHeight = getKeyboardHeight();
  const isKeyboardOpen = keyboardHeight >= KEYBOARD_MIN_HEIGHT;
  const offsetTop = isKeyboardOpen ? Math.max(0, Math.round(window.visualViewport!.pageTop)) : 0;

  requestMutation(() => {
    const { style } = document.documentElement;
    style.setProperty('--ios-page-shift', `${offsetTop}px`);
    style.setProperty('--ios-keyboard-height', `${isKeyboardOpen ? keyboardHeight : 0}px`);
  });

  if (wasKeyboardOpen && !isKeyboardOpen) dropIdleFocus();
  wasKeyboardOpen = isKeyboardOpen;
}

// A field that keeps the focus after the keyboard has gone leaves the bar with arrows and a check mark on the screen
function dropIdleFocus() {
  const { activeElement } = document;
  if (getKeyboardHeight() >= KEYBOARD_MIN_HEIGHT || !(activeElement instanceof HTMLElement)) return;
  if (activeElement.isContentEditable || activeElement.matches('input:not([type="range"]), textarea')) {
    activeElement.blur();
  }
}
