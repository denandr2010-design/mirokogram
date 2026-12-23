import { getActions, getGlobal, setGlobal } from '../global';

import type { ApiChat, ApiMessage, ApiUser } from '../api/types';
import type { GlobalState } from '../global/types';
import { MAIN_THREAD_ID } from '../api/types';

import { SERVICE_NOTIFICATIONS_USER_ID } from '../config';
import { isMessageUnsupported } from '../global/helpers';
import {
  addChatListIds, addChatMessagesById, updateChat, updateChatLastMessageId, updateListedIds, updateUser,
} from '../global/reducers';
import { updateThreadReadState } from '../global/reducers/threads';
import {
  selectChat, selectChatLastMessageId, selectCurrentMessageList, selectUser,
} from '../global/selectors';
import { CHATS_IDB_STORE } from '../util/browser/idb';
import { isUserId } from '../util/entities/ids';
import { isCurrentTabMaster } from '../util/establishMultitabRole';
import { buildCollectionByKey } from '../util/iteratees';
import { isLocalMessageId } from '../util/keys/messageKey';
import { pause } from '../util/schedulers';
import { callApi } from '../api/gramjs';
import { getIsScrolling } from './calmScroll';
import { getIsFeatureOn, subscribeToFeatures } from './features';

// A person can delete a private chat for both sides. By that time it is too late to load it, so what has been seen of
// private chats is copied to this device beforehand. A chat found empty on the server comes back from the copy.
// Whatever is meant to disappear is never copied.

type ChatCopy = {
  user: ApiUser;
  chat: ApiChat;
  messages: ApiMessage[];
  /** The chat is gone from the server, and only this copy is left */
  isKept?: boolean;
};

const COPY_INTERVAL = 20000;
const MAX_MESSAGES = 1000;
const CHECK_DELAY = 1000;
const OWN_DELETION_TIME = 60000;
// So many at once is a clean-up made by the user on another device
const MAX_MISSING_CHATS = 5;

const keptChats = new Map<string, ChatCopy>();
const copiedMessages = new Map<string, Record<number, ApiMessage>>();
const removedIds = new Map<string, Set<number>>();
const ownDeletedChatIds = new Set<string>();
const checkedChatIds = new Set<string>();
const loadedLists = new Set<string>();

let loadPromise: Promise<void> | undefined;
let loadedOwnerId: string | undefined;
let writeQueue: Promise<unknown> = Promise.resolve();

function getIsOn() {
  return getIsFeatureOn('keepDeleted') && getIsFeatureOn('keepChats');
}

function getKey(chatId: string, ownerId = getGlobal().currentUserId) {
  return `${ownerId}:${chatId}`;
}

// One change at a time, so that none of them is lost
function enqueue<T>(action: () => Promise<T>) {
  const result = writeQueue.then(action);
  writeQueue = result.catch(() => undefined);
  return result;
}

function getCanCopyChat(global: GlobalState, chatId: string) {
  if (!isUserId(chatId) || chatId === SERVICE_NOTIFICATIONS_USER_ID || chatId === global.currentUserId) return false;
  const user = selectUser(global, chatId);
  const chat = selectChat(global, chatId);
  return Boolean(user && chat && user.type === 'userTypeRegular' && !user.isSupport && !chat.isProtected);
}

function getCanCopyMessage(message: ApiMessage) {
  const { content } = message;
  return !isLocalMessageId(message.id) && !message.isDeleting && !message.ttlPeriod && !message.isEphemeral
    && !message.isProtected && !content.ttlSeconds && !content.action && !isMessageUnsupported(message);
}

function buildMessageCopy(message: ApiMessage): ApiMessage {
  const { photo, video, document } = message.content;
  // Local links to files don't outlive the page
  return {
    ...message,
    content: {
      ...message.content,
      ...(photo && { photo: { ...photo, blobUrl: undefined } }),
      ...(video && { video: { ...video, blobUrl: undefined, previewBlobUrl: undefined } }),
      ...(document && { document: { ...document, previewBlobUrl: undefined } }),
    },
  };
}

export function initKeptChats() {
  window.setInterval(copyChats, COPY_INTERVAL);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) copyChats();
  });
  subscribeToFeatures(() => {
    if (getIsOn()) void loadKeptChats().then(showKeptChats);
  });
}

function copyChats() {
  const global = getGlobal();
  if (!getIsOn() || !global.currentUserId || !isCurrentTabMaster()) return;
  if (getIsScrolling() && !document.hidden) return;
  Object.entries(global.messages.byChatId).forEach(([chatId, { byId }]) => {
    if (copiedMessages.get(chatId) === byId || !getCanCopyChat(global, chatId)) return;
    copiedMessages.set(chatId, byId);
    void copyChat(global, chatId).catch(() => copiedMessages.delete(chatId));
  });
}

function copyChat(global: GlobalState, chatId: string, isKept?: boolean) {
  const user = selectUser(global, chatId)!;
  const chat = selectChat(global, chatId)!;
  const current = Object.values(global.messages.byChatId[chatId]?.byId || {}).filter(getCanCopyMessage)
    .map(buildMessageCopy);
  const key = getKey(chatId, global.currentUserId);

  return enqueue(async () => {
    const previous = await CHATS_IDB_STORE.get<ChatCopy>(key);
    if (!current.length && !previous) return undefined;
    const removed = removedIds.get(chatId);
    const byId = {
      ...buildCollectionByKey(previous?.messages || [], 'id'), ...buildCollectionByKey(current, 'id'),
    };
    const messages = Object.values(byId).filter(({ id }) => !removed?.has(id)).sort((a, b) => a.id - b.id)
      .slice(-MAX_MESSAGES);
    if (!messages.length) return undefined;

    const copy: ChatCopy = {
      user, chat, messages, isKept: isKept || previous?.isKept,
    };
    if (isKept) copy.messages = messages.map((message) => ({ ...message, isDeletedByOthers: true }));
    await CHATS_IDB_STORE.set(key, copy);
    return copy;
  });
}

export function loadKeptChats() {
  const { currentUserId } = getGlobal();
  if (!currentUserId || !getIsOn()) return Promise.resolve();
  if (loadedOwnerId !== currentUserId) {
    loadedOwnerId = currentUserId;
    keptChats.clear();
    loadPromise = undefined;
  }
  loadPromise ||= enqueue(async () => {
    const entries = await CHATS_IDB_STORE.entries() as [string, ChatCopy][];
    entries.forEach(([key, copy]) => {
      if (copy.isKept && key.startsWith(`${currentUserId}:`)) keptChats.set(copy.user.id, copy);
    });
  }).catch(() => undefined);
  return loadPromise;
}

function showKeptChats() {
  let global = getGlobal();
  global = returnKeptChats(global);
  setGlobal(global);
}

// The server doesn't have these chats in its list
export function returnKeptChats<T extends GlobalState>(global: T) {
  if (!getIsOn() || loadedOwnerId !== global.currentUserId) return global;
  keptChats.forEach(({ user, chat, messages }, chatId) => {
    if (!selectUser(global, chatId)) global = updateUser(global, chatId, user);
    if (!selectChat(global, chatId)) global = updateChat(global, chatId, chat);

    const { active, archived } = global.chats.listIds;
    if (!active?.includes(chatId) && !archived?.includes(chatId)) {
      global = addChatListIds(global, 'active', [chatId]);
    }

    // The person may have written again since then
    const last = messages.findLast(({ isDeletedByOthers }) => isDeletedByOthers);
    if (!last || (selectChatLastMessageId(global, chatId) || 0) > last.id) return;
    global = addChatMessagesById(global, chatId, { [last.id]: last });
    global = updateChatLastMessageId(global, chatId, last.id);
  });
  return global;
}

export function returnKeptMessages<T extends GlobalState>(global: T, chatId: string) {
  const copy = getIsOn() ? keptChats.get(chatId) : undefined;
  if (!copy) return global;
  // The rest, written after that, is on the server and may be newer there
  const messages = copy.messages.filter(({ isDeletedByOthers }) => isDeletedByOthers);
  if (!messages.length) return global;
  global = addChatMessagesById(global, chatId, buildCollectionByKey(messages, 'id'));
  return updateListedIds(global, chatId, MAIN_THREAD_ID, messages.map(({ id }) => id));
}

/** Chats that lose everything known of them at once */
export function findWipedChats(global: GlobalState, ids: number[], ownIds: Set<number>) {
  if (!getIsOn() || ids.some((id) => ownIds.has(id))) return [];
  const idsSet = new Set(ids);
  return Object.entries(global.messages.byChatId).filter(([chatId, { byId }]) => {
    if (ownDeletedChatIds.has(chatId) || !getCanCopyChat(global, chatId)) return false;
    const known = Object.values(byId).filter(({ id, isDeletedByOthers }) => (
      !isLocalMessageId(id) && !isDeletedByOthers
    ));
    return Boolean(known.length) && known.every(({ id }) => idsSet.has(id));
  }).map(([chatId]) => chatId);
}

async function checkIsWiped(chatId: string) {
  const chat = selectChat(getGlobal(), chatId);
  if (!chat) return undefined;
  const result = await callApi('fetchMessages', { chat, threadId: MAIN_THREAD_ID, limit: 1 });
  return result && !result.messages.length;
}

/** Resolves to `false` when the chat is still on the server */
export async function keepWipedChat(chatId: string) {
  // The copy is made before anything else can change the chat
  const copying = copyChat(getGlobal(), chatId);
  await pause(CHECK_DELAY);
  await copying;
  if (ownDeletedChatIds.has(chatId)) return true;
  if (await checkIsWiped(chatId) === false) return false;
  await keepChat(chatId);
  return true;
}

async function keepChat(chatId: string) {
  await loadKeptChats();
  const copy = await copyChat(getGlobal(), chatId, true);
  if (!copy || ownDeletedChatIds.has(chatId)) return;
  keptChats.set(chatId, copy);

  let global = getGlobal();
  global = returnKeptChats(global);
  global = returnKeptMessages(global, chatId);
  global = updateThreadReadState(global, chatId, MAIN_THREAD_ID, { unreadCount: 0 });
  setGlobal(global);
  // An open chat has just been shown empty
  if (selectCurrentMessageList(global)?.chatId === chatId) {
    getActions().loadViewportMessages({ chatId, threadId: MAIN_THREAD_ID });
  }

  const name = [copy.user.firstName, copy.user.lastName].filter(Boolean).join(' ');
  getActions().showNotification({ message: `Чат «${name}» удалён в Telegram. У тебя он остался` });
}

export function noteChatListLoaded(listType: string) {
  loadedLists.add(listType);
  if (!loadedLists.has('active') || !loadedLists.has('archived')) return;
  void loadKeptChats().then(checkMissingChats).catch(() => undefined);
}

// Finds the chats deleted while the site was closed
async function checkMissingChats() {
  let global = getGlobal();
  const { currentUserId } = global;
  if (!getIsOn() || !currentUserId || !isCurrentTabMaster()) return;

  const entries = await CHATS_IDB_STORE.entries() as [string, ChatCopy][];
  global = getGlobal();
  const { active = [], archived = [] } = global.chats.listIds;
  const listedIds = new Set([...active, ...archived]);
  const missing = entries.filter(([key, { user, isKept }]) => (
    key.startsWith(`${currentUserId}:`) && !isKept && !checkedChatIds.has(user.id) && !ownDeletedChatIds.has(user.id)
    && (!listedIds.has(user.id) || !selectChatLastMessageId(global, user.id))
  )).map(([, copy]) => copy);
  if (!missing.length) return;

  missing.forEach(({ user }) => checkedChatIds.add(user.id));
  if (missing.length > MAX_MISSING_CHATS) {
    missing.forEach(({ user }) => forgetKeptChat(user.id));
    return;
  }

  missing.forEach(({ user, chat }) => {
    if (!selectUser(global, user.id)) global = updateUser(global, user.id, user);
    if (!selectChat(global, user.id)) global = updateChat(global, user.id, chat);
  });
  setGlobal(global);

  for (const { user } of missing) {
    if (await checkIsWiped(user.id)) await keepChat(user.id);
  }
}

export function getIsChatKept(chatId: string) {
  return keptChats.has(chatId);
}

export function getKeptChatCount() {
  return keptChats.size;
}

export function markOwnChatDeletion(chatId: string) {
  ownDeletedChatIds.add(chatId);
  window.setTimeout(() => ownDeletedChatIds.delete(chatId), OWN_DELETION_TIME);
  forgetKeptChat(chatId);
}

export function forgetKeptChat(chatId: string) {
  keptChats.delete(chatId);
  copiedMessages.delete(chatId);
  const key = getKey(chatId);
  void enqueue(() => CHATS_IDB_STORE.del(key));
}

// Messages that the user has deleted leave the copy too
export function removeFromCopy(chatId: string, ids: number[]) {
  if (!isUserId(chatId)) return;
  const removed = removedIds.get(chatId) || new Set();
  ids.forEach((id) => removed.add(id));
  removedIds.set(chatId, removed);
  const kept = keptChats.get(chatId);
  if (kept) keptChats.set(chatId, { ...kept, messages: kept.messages.filter(({ id }) => !removed.has(id)) });
  const key = getKey(chatId);
  void enqueue(async () => {
    const copy = await CHATS_IDB_STORE.get<ChatCopy>(key);
    if (!copy) return;
    const messages = copy.messages.filter(({ id }) => !removed.has(id));
    if (messages.length === copy.messages.length) return;
    if (messages.length) await CHATS_IDB_STORE.set(key, { ...copy, messages });
    else await CHATS_IDB_STORE.del(key);
  });
}

// Other accounts on this device keep theirs
export function clearChatCopies(ownerId: string) {
  keptChats.clear();
  copiedMessages.clear();
  return enqueue(async () => {
    const keys = await CHATS_IDB_STORE.keys() as string[];
    await CHATS_IDB_STORE.delMany(keys.filter((key) => key.startsWith(`${ownerId}:`)));
  });
}
