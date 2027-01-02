import { getActions, getGlobal, setGlobal } from '../global';

import type { ApiMessage } from '../api/types';
import type { GlobalState } from '../global/types';
import type { ThreadId } from '../types';
import { MAIN_THREAD_ID } from '../api/types';

import { SERVICE_NOTIFICATIONS_USER_ID } from '../config';
import { isMessageUnsupported } from '../global/helpers';
import {
  addChatMessagesById, deleteChatMessages, removeChatFromChatLists, updateChatMessage, updateListedIds,
} from '../global/reducers';
import {
  selectChat, selectChatMessage, selectCommonBoxChatId, selectUser,
} from '../global/selectors';
import { selectThreadIdFromMessage } from '../global/selectors/threads';
import { isCurrentTabMaster } from '../util/establishMultitabRole';
import { buildCollectionByKey } from '../util/iteratees';
import { isLocalMessageId } from '../util/keys/messageKey';
import {
  readAccountData, removeAccountData, updateAccountData, writeAccountData,
} from './accountStore';
import { getIsFeatureOn } from './features';
import {
  findWipedChats, forgetKeptChat, getIsChatKept, keepWipedChat, removeFromCopy, returnKeptMessages,
} from './keptChats';
import { noteMissedEdits } from './messageEdits';

// Messages that other people delete stay in the open chat with a mark, and their texts go to a list on this device.
// Whatever is meant to disappear does disappear: timed messages and media, and chats with an auto-delete timer.

export type DeletedMessage = {
  key: string;
  chat: string;
  sender: string;
  date: number;
  deletedAt: number;
  text: string;
};

const STORE_KEY = 'mirokogram-deleted';
const MAX_STORED = 500;

const FULL_STORE_KEY = 'mirokogram-deleted-full';
const MAX_FULL = 1000;
// So many gone at once is a cleared history, and it isn't brought back
const MAX_MISSED = 30;
const MAX_QUOTE_LENGTH = 600;

const ownDeletedIds = new Set<number>();
const removedKeys = new Set<string>();
const keptByKey = new Map<string, ApiMessage>();

// What was on the device before the first loading, which starts all lists anew
let messagesBeforeReset: GlobalState['messages']['byChatId'] = {};
let keptPromise: Promise<void> | undefined;

export function markOwnDeletion(chatId: string, ids: number[]) {
  ids.forEach((id) => ownDeletedIds.add(id));
  removeFromCopy(chatId, ids);
}

export function keepDeletedMessages<T extends GlobalState>(global: T, chatId: string | undefined, ids: number[]) {
  const isOn = getIsFeatureOn('keepDeleted');
  const removedIds: number[] = [];
  const kept: DeletedMessage[] = [];
  const wipedChatIds = isOn && !chatId ? findWipedChats(global, ids, ownDeletedIds) : [];
  const wipedMessages = new Map<string, ApiMessage[]>(wipedChatIds.map((id) => [id, []]));
  const removedByChat = new Map<string, number[]>();

  ids.forEach((id) => {
    const isOwnDeletion = ownDeletedIds.delete(id);
    const messageChatId = chatId || selectCommonBoxChatId(global, id);
    const message = messageChatId ? selectChatMessage(global, messageChatId, id) : undefined;
    if (message && wipedMessages.has(message.chatId) && getCanKeep(global, message, true)) {
      wipedMessages.get(message.chatId)!.push(message);
      global = updateChatMessage(global, message.chatId, id, { isDeletedByOthers: true });
      return;
    }
    // Deleted once more, it goes for good
    const isOwnKept = isOwnDeletion && getIsFeatureOn('keepOwnDeleted') && !message?.isDeletedByOthers;
    if (!isOn || (isOwnDeletion && !isOwnKept) || !message || !getCanKeep(global, message, isOwnKept)) {
      removedIds.push(id);
      if (messageChatId) {
        forget(messageChatId, id);
        removedByChat.set(messageChatId, [...(removedByChat.get(messageChatId) || []), id]);
      }
      return;
    }

    if (message.isDeletedByOthers) return;
    global = updateChatMessage(global, message.chatId, id, { isDeletedByOthers: true });
    remember(message);
    kept.push(describeMessage(global, message));
  });

  save(kept);
  removedByChat.forEach((messageIds, id) => removeFromCopy(id, messageIds));
  wipedMessages.forEach((messages, id) => {
    void keepWipedChat(id).catch(() => true).then((isWiped) => {
      if (!isWiped) keepSingleMessages(messages);
    });
  });

  return { global, removedIds };
}

// All of these were the only known messages of a chat that is still there
function keepSingleMessages(messages: ApiMessage[]) {
  let global = getGlobal();
  const incoming = messages.filter(({ isOutgoing }) => !isOutgoing);
  incoming.forEach(remember);
  save(incoming.map((message) => describeMessage(global, message)));

  const outgoing = messages.filter(({ isOutgoing }) => isOutgoing);
  if (!outgoing.length) return;
  const { chatId } = outgoing[0];
  const ids = outgoing.map(({ id }) => id);
  removeFromCopy(chatId, ids);
  global = deleteChatMessages(global, chatId, ids);
  setGlobal(global);
  getActions().requestChatUpdate({ chatId });
}

export function loadKeptMessages() {
  keptPromise ||= readAccountData<ApiMessage[]>(FULL_STORE_KEY).then((messages) => {
    messages?.forEach((message) => {
      if (isMessageUnsupported(message)) return;
      const key = getKey(message.chatId, message.id);
      if (!keptByKey.has(key) && !removedKeys.has(key)) keptByKey.set(key, message);
    });
  }).catch(() => undefined);
  return keptPromise;
}

export function noteMessagesBeforeReset(global: GlobalState) {
  messagesBeforeReset = global.messages.byChatId;
}

// The user has cleared the history on purpose
export function forgetChat(chatId: string) {
  messagesBeforeReset = { ...messagesBeforeReset };
  delete messagesBeforeReset[chatId];
  const keys = Array.from(keptByKey.values()).filter((message) => message.chatId === chatId)
    .map(({ id }) => getKey(chatId, id));
  keys.forEach((key) => {
    removedKeys.add(key);
    keptByKey.delete(key);
  });
  if (keys.length) save([]);
}

// The server sends a part of a chat without what has been deleted. Here the kept messages return to their places, and
// the ones deleted while the site was closed or asleep are found: they are on the device, but not in this part.
export function returnDeletedMessages<T extends GlobalState>(
  global: T,
  globalBeforeLoad: GlobalState,
  chatId: string,
  threadId: ThreadId,
  part: { ids: number[]; offsetId?: number; addOffset?: number },
) {
  if (threadId === MAIN_THREAD_ID) global = returnKeptMessages(global, chatId);
  // The message that the part is counted from belongs to it too, and may itself be gone
  const edgeIds = part.offsetId ? [...part.ids, part.offsetId] : part.ids;
  const known = { ...messagesBeforeReset[chatId]?.byId, ...globalBeforeLoad.messages.byChatId[chatId]?.byId };
  noteMissedEdits(global, known, chatId, part.ids);
  // Nothing at all in a chat is a history cleared on another device
  if (!getIsFeatureOn('keepDeleted') || !part.ids.length) return global;
  const serverIds = new Set(part.ids);
  const minId = Math.min(...edgeIds);
  const maxId = getIsNewestPart(part) ? Infinity : Math.max(...edgeIds);
  // What the server still sends hasn't been deleted after all
  part.ids.forEach((id) => {
    const key = getKey(chatId, id);
    if (!keptByKey.delete(key)) return;
    if (selectChatMessage(global, chatId, id)) {
      global = updateChatMessage(global, chatId, id, { isDeletedByOthers: undefined });
    }
    save([]);
  });
  const getIsInPart = (id: number) => id >= minId && id <= maxId && !serverIds.has(id);

  if (threadId === MAIN_THREAD_ID) {
    const missed = Object.values(known).filter((message) => {
      const key = getKey(chatId, message.id);
      return getIsInPart(message.id) && !isLocalMessageId(message.id) && !keptByKey.has(key) && !removedKeys.has(key)
        && getCanKeep(global, message);
    });
    if (missed.length && missed.length <= MAX_MISSED) {
      missed.forEach(remember);
      save(missed.map((message) => describeMessage(global, message)));
    }
  }

  const returned = Array.from(keptByKey.values()).filter((message) => (
    message.chatId === chatId && getIsInPart(message.id)
    && (threadId === MAIN_THREAD_ID || selectThreadIdFromMessage(global, message) === threadId)));
  if (!returned.length) return global;

  global = addChatMessagesById(global, chatId, buildCollectionByKey(returned, 'id'));
  // The ones that were still in the chat have no mark yet
  returned.forEach(({ id }) => {
    global = updateChatMessage(global, chatId, id, { isDeletedByOthers: true });
  });
  return updateListedIds(global, chatId, threadId, returned.map(({ id }) => id));
}

// The newest part has less after the offset than was asked for
function getIsNewestPart({ ids, offsetId, addOffset = 0 }: { ids: number[]; offsetId?: number; addOffset?: number }) {
  if (!offsetId) return true;
  const askedCount = -addOffset - 1;
  return askedCount > 0 && ids.filter((id) => id > offsetId).length < askedCount;
}

function getKey(chatId: string, id: number) {
  return `${chatId}_${id}`;
}

function remember(message: ApiMessage) {
  const { photo, video, document } = message.content;
  // Local links to files don't outlive the page
  keptByKey.set(getKey(message.chatId, message.id), {
    ...message,
    content: {
      ...message.content,
      photo: photo && { ...photo, blobUrl: undefined },
      video: video && { ...video, blobUrl: undefined, previewBlobUrl: undefined },
      document: document && { ...document, previewBlobUrl: undefined },
    },
    isDeletedByOthers: true,
  });
}

function forget(chatId: string, id: number) {
  const key = getKey(chatId, id);
  removedKeys.add(key);
  if (keptByKey.delete(key)) save([]);
}

function save(described: DeletedMessage[]) {
  if (!isCurrentTabMaster()) return;
  if (described.length) void store(described);
  if (!described.length && !keptPromise) return;
  void loadKeptMessages().then(() => (
    writeAccountData(FULL_STORE_KEY, Array.from(keptByKey.values()).slice(-MAX_FULL))
  )).catch(() => undefined);
}

function getCanKeep(global: GlobalState, message: ApiMessage, withOutgoing = false) {
  const chat = selectChat(global, message.chatId);
  const { content } = message;
  return (withOutgoing || !message.isOutgoing)
    && !isMessageUnsupported(message) && !message.ttlPeriod && !content.ttlSeconds
    && !content.action && !message.isEphemeral
    && !message.isProtected && !chat?.isProtected && message.chatId !== SERVICE_NOTIFICATIONS_USER_ID;
}

export function describeMessage(global: GlobalState, message: ApiMessage): DeletedMessage {
  const user = message.senderId ? selectUser(global, message.senderId) : undefined;
  const chat = selectChat(global, message.chatId);
  const { text, photo, voice, video, sticker, document, audio } = message.content;
  const media = (photo && '[фото]') || (voice && '[голосовое]') || (video && '[видео]')
    || (sticker && `[стикер ${sticker.emoji || ''}]`) || (audio && '[музыка]')
    || (document && `[файл ${document.fileName}]`);

  return {
    key: `${message.chatId}_${message.id}`,
    chat: chat?.title || '',
    sender: [user?.firstName, user?.lastName].filter(Boolean).join(' ') || chat?.title || '',
    date: message.date,
    deletedAt: Math.floor(Date.now() / 1000),
    text: [media, text?.text].filter(Boolean).join(' '),
  };
}

async function store(messages: DeletedMessage[]) {
  await updateAccountData<DeletedMessage[]>(STORE_KEY, (previous) => (
    [...messages, ...(previous || [])].slice(0, MAX_STORED)
  ));
}

export async function getKeptMessages(chatId: string) {
  await loadKeptMessages();
  return Array.from(keptByKey.values()).filter((message) => message.chatId === chatId)
    .sort((a, b) => a.id - b.id);
}

export function clearKeptMessages<T extends GlobalState>(global: T, chatId: string) {
  if (getIsChatKept(chatId)) {
    forgetKeptChat(chatId);
    global = removeChatFromChatLists(global, chatId);
  }
  forgetChat(chatId);
  const byId = global.messages.byChatId[chatId]?.byId || {};
  const ids = Object.values(byId).filter(({ isDeletedByOthers }) => isDeletedByOthers).map(({ id }) => id);
  return ids.length ? deleteChatMessages(global, chatId, ids) : global;
}

// Such a message is gone from the server, and an answer can't refer to it
export function getDeletedQuote(global: GlobalState, chatId: string, replyToId?: number) {
  const message = replyToId ? selectChatMessage(global, chatId, replyToId) : undefined;
  if (!message?.isDeletedByOthers || !getIsFeatureOn('quoteDeleted')) return undefined;
  const { sender, text } = describeMessage(global, message);
  return `${sender}: ${text}`.slice(0, MAX_QUOTE_LENGTH);
}

export async function loadDeletedMessages() {
  return await readAccountData<DeletedMessage[]>(STORE_KEY) || [];
}

export async function clearDeletedMessages(userId = getGlobal().currentUserId) {
  keptByKey.clear();
  messagesBeforeReset = {};
  if (!userId) return;
  await Promise.all([removeAccountData(FULL_STORE_KEY, userId), removeAccountData(STORE_KEY, userId)]);
}
