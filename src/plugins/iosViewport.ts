import { requestMutation } from '../lib/fasterdom/fasterdom';
import { IS_IOS, IS_PWA } from '../util/browser/windowEnvironment';
import { showPluginDialog } from './pluginHost';

// iOS does not resize the page for its keyboard: it moves the whole page up, header included, and shows bare background
// below. Here the page is moved back, and the chat alone gives way to the keyboard over a full-height wallpaper.

const KEYBOARD_MIN_HEIGHT = 150;
const FOCUS_CHECK_DELAY = 900;
const ICON_CHECK_DELAY = 4000;
const ICON_NOTICE_KEY = 'mirokogram-icon-notice';
const NOTCH_MIN_SCREEN_HEIGHT = 812;

let wasKeyboardOpen = false;
let lastStyle = '';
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
  window.setTimeout(checkIcon, ICON_CHECK_DELAY);
}

// iOS remembers the kind of the status bar from the moment the icon was added. Under an old icon the page can't reach
// under the clock, and a plain strip stays there whatever the page does.
function checkIcon() {
  if (!IS_PWA || window.innerWidth > window.innerHeight || localStorage.getItem(ICON_NOTICE_KEY)) return;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-top)';
  document.body.appendChild(probe);
  const inset = probe.offsetHeight;
  probe.remove();
  if (inset || window.screen.height < NOTCH_MIN_SCREEN_HEIGHT) return;

  localStorage.setItem(ICON_NOTICE_KEY, '1');
  void showPluginDialog({
    title: 'Чёрная полоса сверху',
    message: 'Её держит старая иконка: айфон запомнил вид полосы, когда ты её добавлял. Открой сайт в Safari и добавь '
      + 'на экран «Домой» ещё раз.\n\nУ новой иконки своя память: в ней надо заново войти в аккаунт и поставить '
      + 'плагины. Поэтому старую удаляй, только когда всё настроишь в новой.',
    positive: 'Понятно',
  });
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
  const offsetTop = isKeyboardOpen ? Math.max(0, Math.round(window.visualViewport!.offsetTop)) : 0;

  // Every write makes the browser restyle the whole page, and these events come in bursts
  const newStyle = `${offsetTop} ${isKeyboardOpen ? keyboardHeight : 0}`;
  if (newStyle !== lastStyle) {
    lastStyle = newStyle;
    requestMutation(() => {
      const { style } = document.documentElement;
      style.setProperty('--ios-page-shift', `${offsetTop}px`);
      style.setProperty('--ios-keyboard-height', `${isKeyboardOpen ? keyboardHeight : 0}px`);
    });
  }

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
