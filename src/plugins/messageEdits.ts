import type { ApiMessage } from '../api/types';
import type { GlobalState } from '../global/types';

import { SERVICE_NOTIFICATIONS_USER_ID } from '../config';
import { selectChat, selectChatMessage } from '../global/selectors';
import { isCurrentTabMaster } from '../util/establishMultitabRole';
import { readAccountData, removeAccountData, writeAccountData } from './accountStore';
import { getIsFeatureOn } from './features';

// Old texts of edited messages stay on this device. The ones edited while the site was closed are found by comparing
// what was here before with what the server sends.

export type EditVersion = { text: string; date: number };
type EditHistory = { versions: EditVersion[]; lastDate: number };

const STORE_KEY = 'mirokogram-edits';
const MAX_MESSAGES = 1000;
const MAX_VERSIONS = 30;

let histories = new Map<string, EditHistory>();
let loadPromise: Promise<void> | undefined;

function getKey(chatId: string, id: number) {
  return `${chatId}_${id}`;
}

export function loadEdits() {
  loadPromise ||= readAccountData<[string, EditHistory][]>(STORE_KEY).then((entries) => {
    // What has come during the loading is newer
    histories = new Map([...(entries || []), ...histories]);
  }).catch(() => undefined);
  return loadPromise;
}

function save() {
  if (!isCurrentTabMaster()) return;
  void loadEdits().then(() => (
    writeAccountData(STORE_KEY, Array.from(histories.entries()).slice(-MAX_MESSAGES))
  )).catch(() => undefined);
}

function getCanKeep(global: GlobalState, message: ApiMessage) {
  return getIsFeatureOn('saveEdits') && !message.ttlPeriod && !message.content.ttlSeconds && !message.isProtected
    && !selectChat(global, message.chatId)?.isProtected && message.chatId !== SERVICE_NOTIFICATIONS_USER_ID;
}

export function noteEdit(global: GlobalState, oldMessage: ApiMessage, chatId: string, id: number) {
  const message = selectChatMessage(global, chatId, id);
  const oldText = oldMessage.content.text?.text;
  if (!message?.isEdited || !oldText || oldText === message.content.text?.text || !getCanKeep(global, message)) return;

  const key = getKey(chatId, id);
  const { versions = [], lastDate = message.date } = histories.get(key) || {};
  if (versions[versions.length - 1]?.text === oldText) return;
  // The latest go to the end, so the oldest are the first to leave
  histories.delete(key);
  histories.set(key, {
    versions: [...versions, { text: oldText, date: lastDate }].slice(-MAX_VERSIONS),
    lastDate: message.editDate || message.date,
  });
  save();
}

export function noteMissedEdits(
  global: GlobalState, known: Record<number, ApiMessage>, chatId: string, ids: number[],
) {
  ids.forEach((id) => {
    if (known[id]) noteEdit(global, known[id], chatId, id);
  });
}

export function getEditVersions(chatId: string, id: number) {
  return histories.get(getKey(chatId, id))?.versions;
}

export function getEditedCount() {
  return histories.size;
}

export function addEditHistories(entries: [string, EditHistory][]) {
  histories = new Map([...entries, ...histories]);
  save();
}

export function clearEdits() {
  histories.clear();
  save();
}

export function forgetAccountEdits(userId: string) {
  histories.clear();
  return removeAccountData(STORE_KEY, userId);
}
