import { getActions, getGlobal } from '../global';

import { MAIN_THREAD_ID } from '../api/types';

import { requestMutation } from '../lib/fasterdom/fasterdom';
import { selectChat } from '../global/selectors';
import { selectListedIds } from '../global/selectors/messages';
import { IS_TOUCH_ENV } from '../util/browser/windowEnvironment';
import { getIsScrolling } from './calmScroll';

// Rows answer to a finger at once, before the screen that they open is ready, and a chat that isn't here yet starts
// loading while the finger is still on it

// A finger that scrolls moves by then
const TOUCH_DELAY = 40;
const MIN_PRESS_DURATION = 90;
const ROW_SELECTOR = '.ListItem:not(.is-static, .disabled, .inactive) > .ListItem-button, '
  + '[data-list-row][role="button"]:not([aria-disabled="true"])';
const CHAT_SELECTOR = '.Chat[data-testid^="chat-item-"]';
const CHAT_PREFIX = 'chat-item-';

let timer: number | undefined;
let pressedRow: Element | undefined;

export function initQuickOpen() {
  if (!IS_TOUCH_ENV) return;
  document.addEventListener('touchstart', handleStart, { passive: true });
  document.addEventListener('touchend', handleEnd, { passive: true });
  ['touchmove', 'touchcancel'].forEach((name) => {
    document.addEventListener(name, handleLeave, { passive: true });
  });
}

function handleStart({ target, touches }: TouchEvent) {
  handleLeave();
  if (touches.length > 1 || getIsScrolling() || !(target instanceof Element)) return;
  const row = target.closest('[data-nested-control]') ? undefined : target.closest(ROW_SELECTOR);
  if (!row) return;
  timer = window.setTimeout(() => {
    timer = undefined;
    press(row);
    const chatId = row.closest<HTMLElement>(CHAT_SELECTOR)?.dataset.testid?.slice(CHAT_PREFIX.length);
    if (chatId) load(chatId);
  }, TOUCH_DELAY);
  pressedRow = row;
}

function handleEnd() {
  const row = pressedRow;
  if (!row) return;
  // A tap may be shorter than the delay
  if (timer) press(row);
  window.clearTimeout(timer);
  timer = undefined;
  pressedRow = undefined;
  window.setTimeout(() => release(row), MIN_PRESS_DURATION);
}

function handleLeave() {
  window.clearTimeout(timer);
  timer = undefined;
  if (pressedRow) release(pressedRow);
  pressedRow = undefined;
}

function press(row: Element) {
  requestMutation(() => row.toggleAttribute('data-pressed', true));
}

function release(row: Element) {
  requestMutation(() => row.removeAttribute('data-pressed'));
}

function load(chatId: string) {
  const global = getGlobal();
  const chat = selectChat(global, chatId);
  if (!chat || chat.isForum || chat.isRestricted || selectListedIds(global, chatId, MAIN_THREAD_ID)?.length) return;
  getActions().loadViewportMessages({ chatId, threadId: MAIN_THREAD_ID });
}
