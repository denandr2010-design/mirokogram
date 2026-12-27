import { addCallback } from '../../lib/teact/teactn';
import { getActions, getGlobal } from '../../global';

import type { ThreadId } from '../../types';
import { MAIN_THREAD_ID } from '../../api/types';
import { LeftColumnContent } from '../../types';

import { requestMutation } from '../../lib/fasterdom/fasterdom';
import { selectChat, selectIsCurrentUserFrozen } from '../../global/selectors';
import { createCallbackManager } from '../../util/callbacks';
import { formatShareText, processDeepLink } from '../../util/deeplink';
import { validateFiles } from '../../util/files';
import { pause } from '../../util/schedulers';
import {
  callNative, connectToNative, getNativeInfo, IS_NATIVE_APP, type NativeInfo, type NativeInsets, subscribeToNative,
} from './bridge';

type SharedFile = { url: string; name: string; type?: string };

const FIRST_SCREEN = '#Main, .Auth, #auth-phone-number-form, #auth-qr-form, #LockScreen';
const SCREEN_CHECK_INTERVAL = 50;
const MAX_SCREEN_CHECKS = 400;
const SYNC_CHECK_INTERVAL = 200;
const DARK_LIMIT = 0.5;
const COMPOSER_SELECTOR = '#MiddleColumn .Composer';
const KEYBOARD_DURATION = 260;
const KEYBOARD_EASING = 'cubic-bezier(0.2, 0, 0, 1)';

const { addCallback: subscribeToNativeKeyboard, runCallbacks: runKeyboardCallbacks } = createCallbackManager();
export { subscribeToNativeKeyboard };

let insets: NativeInsets = {};
let isForeground = true;
let lastTheme = '';
let openMain: NoneToVoidFunction | undefined;
const mainPromise = new Promise<void>((resolve) => {
  openMain = resolve;
});

export function getIsNativeInBackground() {
  return IS_NATIVE_APP && !isForeground;
}

export function getIsNativeKeyboardShown() {
  return Boolean(insets.hasKeyboard);
}

/** Only of a keyboard that lies over the page. For the other fields the page itself gets shorter */
export function getNativeKeyboardHeight() {
  return insets.overlay || 0;
}

/** For the screens before the login as well */
export function initNativeApp() {
  if (!IS_NATIVE_APP) return;
  document.documentElement.classList.add('mg-native');
  applyInfo(getNativeInfo());

  subscribeToNative('info', ({ info }) => applyInfo(info));
  subscribeToNative('insets', (event) => applyInsets(event.insets));
  subscribeToNative('foreground', (event) => {
    isForeground = event.isForeground;
  });
  subscribeToNative('link', async ({ url }) => {
    await waitForChats();
    if (/^https?:/.test(url)) getActions().openTelegramLink({ url });
    else processDeepLink(url);
  });
  subscribeToNative('share', handleShare);
  subscribeToNative('shortcut', handleShortcut);
  subscribeToNative('openChat', handleOpenChat);
  subscribeToNative('reply', handleReply);
  subscribeToNative('read', async ({ chatId }) => {
    await waitForChats();
    getActions().markChatMessagesRead({ id: chatId });
  });
  subscribeToNative('answerCall', async () => {
    await waitForChats();
    if (getGlobal().phoneCall?.state === 'requested') getActions().requestMasterAndAcceptCall();
  });
  subscribeToNative('declineCall', async () => {
    await waitForChats();
    getActions().hangUp();
  });

  document.addEventListener('focusin', chooseKeyboardMode);
  // The color of the bars follows the page
  const observer = new MutationObserver(sendTheme);
  observer.observe(document.documentElement, { attributeFilter: ['class'] });
  observer.observe(document.querySelector('meta[name="theme-color"]')!, { attributeFilter: ['content'] });
  sendTheme();

  addCallback(watchCalls);
  connectToNative();
  void reportFirstScreen();
}

/** The chats are on the screen now, so what has come from outside can be opened */
export function handleNativeMain() {
  if (!IS_NATIVE_APP) return;
  openMain!();
}

async function waitForChats() {
  await mainPromise;
  while (!getGlobal().isSynced) await pause(SYNC_CHECK_INTERVAL);
}

async function reportFirstScreen() {
  for (let i = 0; i < MAX_SCREEN_CHECKS && !document.querySelector(FIRST_SCREEN); i++) {
    await pause(SCREEN_CHECK_INTERVAL);
  }
  if (!document.querySelector(FIRST_SCREEN)) return;
  getNativeInfo().isStarted = true;
  callNative('shown');

  let wasAuthorized: boolean | undefined;
  const report = () => {
    const isAuthorized = getGlobal().auth.state === 'authorizationStateReady' && Boolean(getGlobal().currentUserId);
    if (isAuthorized === wasAuthorized) return;
    wasAuthorized = isAuthorized;
    callNative('ready', { isAuthorized });
  };
  addCallback(report);
  report();
}

function applyInfo(info: NativeInfo) {
  isForeground = info.isForeground;
  applyInsets(info.insets);
}

function applyInsets(newInsets: NativeInsets) {
  const oldInsets = insets;
  insets = newInsets;
  requestMutation(() => {
    const { style, classList } = document.documentElement;
    (['top', 'right', 'bottom', 'left'] as const).forEach((side) => {
      if (newInsets[side] !== undefined && newInsets[side] !== oldInsets[side]) {
        style.setProperty(`--native-area-${side}`, `${newInsets[side]}px`);
      }
    });
    classList.toggle('mg-buttonNavigation', Boolean(newInsets.hasButtons));
  });
  if ((newInsets.overlay || 0) === (oldInsets.overlay || 0) && newInsets.hasKeyboard === oldInsets.hasKeyboard) return;

  runKeyboardCallbacks();
  slideChat((newInsets.overlay || 0) - (oldInsets.overlay || 0));
}

// The chat takes its new height at once, and then only looks as if it moved together with the keyboard
function slideChat(distance: number) {
  if (!distance || document.body.classList.contains('no-page-transitions')) return;
  requestMutation(() => {
    document.querySelectorAll('#MiddleColumn .middle-column-footer, #MiddleColumn .MessageList').forEach((element) => {
      element.animate([{ translate: `0 ${distance}px` }, { translate: '0 0' }], {
        duration: KEYBOARD_DURATION, easing: KEYBOARD_EASING,
      });
    });
  });
}

// Under a chat the keyboard lies over the wallpaper, which stays still. Forms and mini apps need a shorter page
function chooseKeyboardMode(e: FocusEvent) {
  const target = e.target as HTMLElement;
  if (!target.matches('input, textarea, iframe, [contenteditable]')) return;
  callNative('keyboardMode', { isOverlay: Boolean(target.closest(COMPOSER_SELECTOR)) });
}

function sendTheme() {
  const color = document.querySelector('meta[name="theme-color"]')!.getAttribute('content') || '#ffffff';
  const context = document.createElement('canvas').getContext('2d')!;
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  const hex = `#${[red, green, blue].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
  if (hex === lastTheme) return;
  lastTheme = hex;
  const brightness = (red * 0.299 + green * 0.587 + blue * 0.114) / 255;
  callNative('theme', { color: hex, isDark: brightness < DARK_LIMIT });
}

let wasRinging = false;
let wasTalking = false;

function watchCalls() {
  const { phoneCall, groupCalls, currentUserId } = getGlobal();
  const isRinging = phoneCall?.state === 'requested' && phoneCall.adminId !== currentUserId;
  if (wasRinging && !isRinging) callNative('callEnd');
  wasRinging = isRinging;

  const isTalking = Boolean(phoneCall && !isRinging && phoneCall.state !== 'discarded')
    || Boolean(groupCalls.activeGroupCallId);
  if (isTalking !== wasTalking) callNative('talking', { isTalking });
  wasTalking = isTalking;
}

async function handleShare({ text, title, files, chatId }: {
  text?: string; title?: string; files?: SharedFile[]; chatId?: string;
}) {
  await waitForChats();
  const loaded = await Promise.all((files || []).map(async ({ url, name, type }) => {
    const response = await fetch(url);
    return response.ok ? new File([await response.blob()], name, { type }) : undefined;
  }));
  const found = loaded.filter(Boolean);
  if (files?.length && !found.length) {
    getActions().showNotification({ message: 'Не получилось открыть файл из другого приложения' });
    return;
  }
  getActions().openChatWithDraft({
    chatId: chatId && selectChat(getGlobal(), chatId) ? chatId : undefined,
    text: formatShareText(undefined, text, text?.includes(title || '') ? undefined : title),
    files: found.length ? validateFiles(found) : undefined,
  });
}

async function handleShortcut({ name }: { name?: string }) {
  await waitForChats();
  const { openChat, openLeftColumnContent } = getActions();
  if (name === 'saved') {
    openChat({ id: getGlobal().currentUserId });
    return;
  }
  openChat({ id: undefined });
  openLeftColumnContent({
    contentKey: name === 'music' ? LeftColumnContent.Music : LeftColumnContent.GlobalSearch,
  });
}

async function handleOpenChat({ chatId, messageId, threadId }: {
  chatId: string; messageId?: number; threadId?: string;
}) {
  await mainPromise;
  const { focusMessage, openChat } = getActions();
  if (messageId) {
    focusMessage({
      chatId, messageId, threadId: parseThreadId(threadId), shouldReplaceHistory: true, noHighlight: true,
    });
  } else {
    openChat({ id: chatId, shouldReplaceHistory: true });
  }
}

async function handleReply({ chatId, threadId, messageId, text }: {
  chatId: string; threadId?: string; messageId?: number; text: string;
}) {
  await waitForChats();
  if (selectIsCurrentUserFrozen(getGlobal())) return;
  const { sendMessage, markChatMessagesRead } = getActions();
  sendMessage({
    messageList: { chatId, threadId: parseThreadId(threadId) || MAIN_THREAD_ID, type: 'thread' },
    text,
    noCurrentStoryReply: true,
  });
  if (messageId) markChatMessagesRead({ id: chatId });
}

function parseThreadId(threadId?: string): ThreadId | undefined {
  if (!threadId) return undefined;
  return /^\d+$/.test(threadId) ? Number(threadId) : threadId;
}
