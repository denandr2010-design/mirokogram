import type { ApiMessage } from '../api/types';
import type { GlobalState } from '../global/types';

import { SERVICE_NOTIFICATIONS_USER_ID } from '../config';
import { updateChatMessage } from '../global/reducers';
import {
  selectChat, selectChatMessage, selectCommonBoxChatId, selectUser,
} from '../global/selectors';
import { MAIN_IDB_STORE } from '../util/browser/idb';
import { isCurrentTabMaster } from '../util/establishMultitabRole';
import { getIsFeatureOn } from './features';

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

const ownDeletedIds = new Set<number>();

export function markOwnDeletion(ids: number[]) {
  ids.forEach((id) => ownDeletedIds.add(id));
}

export function keepDeletedMessages<T extends GlobalState>(global: T, chatId: string | undefined, ids: number[]) {
  const isOn = getIsFeatureOn('keepDeleted');
  const removedIds: number[] = [];
  const kept: DeletedMessage[] = [];

  ids.forEach((id) => {
    const isOwnDeletion = ownDeletedIds.delete(id);
    const messageChatId = chatId || selectCommonBoxChatId(global, id);
    const message = messageChatId ? selectChatMessage(global, messageChatId, id) : undefined;
    if (!isOn || isOwnDeletion || !message || !getCanKeep(global, message)) {
      removedIds.push(id);
      return;
    }

    if (message.isDeletedByOthers) return;
    global = updateChatMessage(global, message.chatId, id, { isDeletedByOthers: true });
    kept.push(describe(global, message));
  });

  if (kept.length && isCurrentTabMaster()) void store(kept);

  return { global, removedIds };
}

function getCanKeep(global: GlobalState, message: ApiMessage) {
  const chat = selectChat(global, message.chatId);
  const { content } = message;
  return !message.isOutgoing && !message.ttlPeriod && !content.ttlSeconds && !content.action && !message.isEphemeral
    && !message.isProtected && !chat?.isProtected && message.chatId !== SERVICE_NOTIFICATIONS_USER_ID;
}

function describe(global: GlobalState, message: ApiMessage): DeletedMessage {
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
  await MAIN_IDB_STORE.update<DeletedMessage[]>(STORE_KEY, (previous) => (
    [...messages, ...(previous || [])].slice(0, MAX_STORED)
  ));
}

export async function loadDeletedMessages() {
  return await MAIN_IDB_STORE.get<DeletedMessage[]>(STORE_KEY) || [];
}

export function clearDeletedMessages() {
  return MAIN_IDB_STORE.del(STORE_KEY);
}
