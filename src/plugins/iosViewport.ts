import { addCallback } from '../lib/teact/teactn';

import type { GlobalState } from '../global/types';

import { MOBILE_SCREEN_MAX_WIDTH } from '../config';
import { requestMutation } from '../lib/fasterdom/fasterdom';
import { selectCurrentMessageList, selectIsMediaViewerOpen, selectTabState } from '../global/selectors';
import { IS_ANDROID, IS_IOS, IS_PWA } from '../util/browser/windowEnvironment';
import { createCallbackManager } from '../util/callbacks';
import { IS_NATIVE_APP } from './nativeApp/bridge';
import { getIsNativeKeyboardShown, getNativeKeyboardHeight, subscribeToNativeKeyboard } from './nativeApp/nativeApp';
import { showPluginDialog } from './pluginHost';
import { initSwipeScroll } from './swipeScroll';

// iOS does not resize the page for its keyboard: it moves the whole page up, header included, and shows bare background
// below. Here the page is moved back, and the chat alone gives way to the keyboard over a full-height wallpaper.

const KEYBOARD_MIN_HEIGHT = 150;
const KEYBOARD_CHECK_INTERVAL = 400;
const FOCUS_CHECK_DELAY = 900;
// A busy phone takes long to bring the keyboard after a tap
const TAP_FOCUS_WINDOW = 1500;
const BLUR_CHECK_DELAY = 50;
// How far a finger pulls the messages down before the keyboard goes
const CLOSE_DISTANCE = 32;
const ICON_CHECK_DELAY = 4000;
const ZOOM_CHECK_DELAY = 300;
const ICON_NOTICE_KEY = 'mirokogram-icon-notice';
const NOTCH_MIN_SCREEN_HEIGHT = 812;
const MAX_SCREEN_GAP = 120;
const ISLAND_MIN_INSET = 55;
const DRAG_SLOP = 3;
const HOLD_DELAY = 350;

let wasKeyboardOpen = false;
let lastStyle = '';
let screenGap = 0;
let lastTouchAt = -TAP_FOCUS_WINDOW;
let focusTimer: number | undefined;
let blurTimer: number | undefined;
let watchTimer: number | undefined;
let lastScreen = '';
let zoomTimer: number | undefined;

const { addCallback: subscribeToKeyboard, runCallbacks: runKeyboardCallbacks } = createCallbackManager();
export { subscribeToKeyboard };

export function initIosViewport() {
  const { visualViewport } = window;
  if (!visualViewport || (!IS_IOS && !IS_ANDROID)) return;

  visualViewport.addEventListener('resize', update);
  visualViewport.addEventListener('scroll', update);
  window.addEventListener('resize', update);
  subscribeToNativeKeyboard(update);
  addCallback(watchScreen);
  update();
  // Chrome doesn't resize the page for the keyboard either, and has no other troubles
  if (!IS_IOS) return;

  if (IS_PWA) document.documentElement.classList.add('ios-app');
  document.addEventListener('touchend', () => {
    lastTouchAt = performance.now();
  }, { passive: true, capture: true });
  document.addEventListener('focusin', () => {
    update();
    // The keyboard comes only after a tap, a field that was chosen by a script would stay without it
    if (performance.now() - lastTouchAt > TAP_FOCUS_WINDOW) scheduleFocusCheck();
    else window.clearTimeout(focusTimer);
  });
  // The size of the page changes only after the keyboard has gone, and sometimes doesn't change at all
  document.addEventListener('focusout', () => {
    window.clearTimeout(blurTimer);
    blurTimer = window.setTimeout(update, BLUR_CHECK_DELAY);
  });
  window.addEventListener('scroll', update);
  document.addEventListener('gesturestart', preventZoom, { passive: false });
  document.addEventListener('touchstart', handleTouchStart, { passive: true });
  initSwipeScroll();
  update();
  // Phones with a plain notch leave less room for the status bar
  if (measureTopInset() >= ISLAND_MIN_INSET) document.documentElement.classList.add('ios-island');
  window.setTimeout(checkIcon, ICON_CHECK_DELAY);
}

// iOS remembers the kind of the status bar from the moment the icon was added. Under an old icon the page can't reach
// under the clock, and a plain strip stays there whatever the page does.
function checkIcon() {
  if (!IS_PWA || window.innerWidth > window.innerHeight || localStorage.getItem(ICON_NOTICE_KEY)) return;
  if (measureTopInset() || window.screen.height < NOTCH_MIN_SCREEN_HEIGHT) return;

  localStorage.setItem(ICON_NOTICE_KEY, '1');
  void showPluginDialog({
    title: 'Чёрная полоса сверху',
    message: 'Её держит старая иконка: айфон запомнил вид полосы, когда ты её добавлял. Открой сайт в Safari и добавь '
      + 'на экран «Домой» ещё раз.\n\nУ новой иконки своя память: в ней надо заново войти в аккаунт и поставить '
      + 'плагины. Поэтому старую удаляй, только когда всё настроишь в новой.',
    positive: 'Понятно',
  });
}

function measureTopInset() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-top)';
  document.body.appendChild(probe);
  const inset = probe.offsetHeight;
  probe.remove();
  return inset;
}

// With the page under the clock, iOS lays it out as if the clock strip were still taken: it ends that much above the
// bottom of the screen
function getScreenGap() {
  if (!IS_IOS || !IS_PWA || window.innerWidth > window.innerHeight) return 0;
  const gap = Math.round(window.screen.height - document.documentElement.clientHeight);
  return gap > 0 && gap <= MAX_SCREEN_GAP && measureTopInset() ? gap : 0;
}

// Over the keyboard iOS lets a finger drag the whole page around, header and field included, as soon as the list under
// the finger can't scroll any further
function handleTouchStart(e: TouchEvent) {
  if (!wasKeyboardOpen || e.touches.length > 1) return;
  const { clientX: startX, clientY: startY } = e.touches[0];
  const target = e.target as HTMLElement;
  const isInMessages = Boolean(target.closest('.MessageList'));
  const startedAt = performance.now();
  let isBlocked: boolean | undefined;

  const handleMove = (event: TouchEvent) => {
    const x = event.touches[0].clientX - startX;
    const y = event.touches[0].clientY - startY;
    if (isBlocked === undefined) {
      if (Math.hypot(x, y) < DRAG_SLOP) return;
      // A finger that has rested first moves the text cursor or a selection
      isBlocked = performance.now() - startedAt < HOLD_DELAY && !getCanScroll(target, x, y);
    }
    if (isBlocked && event.cancelable) event.preventDefault();
    if (isInMessages && y > CLOSE_DISTANCE && y > Math.abs(x)) closeKeyboard();
  };
  const handleEnd = () => {
    target.removeEventListener('touchmove', handleMove);
    target.removeEventListener('touchend', handleEnd);
    target.removeEventListener('touchcancel', handleEnd);
  };
  // Bound to the touched element, so that an ordinary scroll never waits for a script
  target.addEventListener('touchmove', handleMove, { passive: false });
  target.addEventListener('touchend', handleEnd);
  target.addEventListener('touchcancel', handleEnd);
}

function getCanScroll(target: HTMLElement, x: number, y: number) {
  if (target instanceof HTMLInputElement && target.type === 'range') return true;
  const isVertical = Math.abs(y) >= Math.abs(x);
  let element: HTMLElement | null = target;
  while (element && element !== document.body) {
    const { overflowX, overflowY } = getComputedStyle(element);
    if (isVertical) {
      const room = element.scrollHeight - element.clientHeight;
      if (room > 1 && /auto|scroll/.test(overflowY)
        && (y > 0 ? element.scrollTop > 0 : element.scrollTop < room - 1)) return true;
    } else {
      const room = element.scrollWidth - element.clientWidth;
      if (room > 1 && /auto|scroll/.test(overflowX)
        && (x > 0 ? element.scrollLeft > 0 : element.scrollLeft < room - 1)) return true;
    }
    element = element.parentElement;
  }
  return false;
}

function preventZoom(e: Event) {
  e.preventDefault();
}

// iOS ignores `user-scalable=no` for its own gestures, and a page left enlarged can't be put back by hand.
// Any change of the viewport tag makes it apply the scale again.
function resetZoom() {
  const { visualViewport } = window;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta || !visualViewport || visualViewport.scale <= 1.01) return;
  meta.content = meta.content.includes('maximum-scale=1.0,')
    ? meta.content.replace('maximum-scale=1.0,', 'maximum-scale=1,')
    : meta.content.replace('maximum-scale=1,', 'maximum-scale=1.0,');
}

function getKeyboardHeight() {
  if (IS_NATIVE_APP) return getNativeKeyboardHeight();
  const { visualViewport } = window;
  // A zoomed page is smaller for another reason
  if (!visualViewport || visualViewport.scale > 1.01) return 0;
  return Math.max(0, Math.round(document.documentElement.clientHeight + screenGap - visualViewport.height));
}

// iOS shows its keyboard only for a field, and reports a closed one late or never. A field inside of a frame can't be
// seen from here
function getHasField() {
  const { activeElement } = document;
  return activeElement instanceof HTMLIFrameElement || getIsField(activeElement);
}

function getIsField(element: Element | null): element is HTMLElement {
  return element instanceof HTMLElement
    && (element.isContentEditable || element.matches('input:not([type="range"]), textarea'));
}

function update() {
  if (window.visualViewport!.scale > 1.01) {
    if (!IS_IOS) return;
    window.clearTimeout(zoomTimer);
    zoomTimer = window.setTimeout(resetZoom, ZOOM_CHECK_DELAY);
    return;
  }
  if (!wasKeyboardOpen) screenGap = getScreenGap();
  const keyboardHeight = getKeyboardHeight();
  const isKeyboardOpen = keyboardHeight >= KEYBOARD_MIN_HEIGHT && (!IS_IOS || getHasField());
  const isShown = IS_NATIVE_APP ? getIsNativeKeyboardShown() : isKeyboardOpen;
  const { pageTop, offsetTop: viewOffsetTop } = window.visualViewport!;
  // Fixed layers inside a taller `body` move with the document
  const offsetTop = isKeyboardOpen ? Math.max(0, Math.round(screenGap ? pageTop : viewOffsetTop)) : 0;

  // Every write makes the browser restyle the whole page, and these events come in bursts
  const newStyle = `${offsetTop} ${isKeyboardOpen ? keyboardHeight : 0} ${screenGap} ${isShown}`;
  if (newStyle !== lastStyle) {
    lastStyle = newStyle;
    runKeyboardCallbacks();
    requestMutation(() => {
      const { style } = document.documentElement;
      style.setProperty('--ios-screen-height', `${window.screen.height}px`);
      document.documentElement.classList.toggle('ios-gap', Boolean(screenGap));
      document.body.classList.toggle('keyboard-visible', isShown);
      style.setProperty('--ios-page-shift', `${offsetTop}px`);
      style.setProperty('--ios-keyboard-height', `${isKeyboardOpen ? keyboardHeight : 0}px`);
    });
  }

  // The keyboard leaves a taller document scrolled
  if (!isKeyboardOpen && window.scrollY) window.scrollTo(0, 0);
  // Between two fields the keyboard may go for a moment
  if (IS_IOS && wasKeyboardOpen && !isKeyboardOpen) scheduleFocusCheck();
  if (isKeyboardOpen && IS_IOS) {
    watchTimer ||= window.setInterval(update, KEYBOARD_CHECK_INTERVAL);
  } else {
    window.clearInterval(watchTimer);
    watchTimer = undefined;
  }
  wasKeyboardOpen = isKeyboardOpen;
}

// A field that keeps the focus after the keyboard has gone leaves the bar with arrows and a check mark on the screen
function scheduleFocusCheck() {
  window.clearTimeout(focusTimer);
  focusTimer = window.setTimeout(() => {
    if (getKeyboardHeight() < KEYBOARD_MIN_HEIGHT) closeKeyboard();
  }, FOCUS_CHECK_DELAY);
}

export function closeKeyboard() {
  const { activeElement } = document;
  if (!getIsField(activeElement)) return;
  activeElement.blur();
  update();
}

// A tap on a chat in the search leaves the focus in the search, so the keyboard would come along into the chat
function watchScreen(global: GlobalState) {
  const { chatId, threadId, type } = selectCurrentMessageList(global) || {};
  const { isLeftColumnShown } = selectTabState(global);
  const screen = [chatId, threadId, type, isLeftColumnShown, selectIsMediaViewerOpen(global)].join(' ');
  if (screen === lastScreen) return;
  const isFirst = !lastScreen;
  lastScreen = screen;
  if (!isFirst && window.innerWidth <= MOBILE_SCREEN_MAX_WIDTH) closeKeyboard();
}
