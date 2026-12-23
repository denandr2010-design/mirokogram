import { getActions, getGlobal } from '../global';

import { MUTE_INDEFINITE_TIMESTAMP, SERVICE_NOTIFICATIONS_USER_ID, UNMUTE_TIMESTAMP } from '../config';
import {
  isChatArchived, isChatBasicGroup, isChatCommunity, isUserBot,
} from '../global/helpers';
import { getIsChatMuted } from '../global/helpers/notifications';
import {
  selectChat, selectIsCurrentUserFrozen, selectNotifyDefaults, selectNotifyException, selectUser,
} from '../global/selectors';
import { isUserId } from '../util/entities/ids';
import { pause } from '../util/schedulers';
import { showPluginDialog } from './pluginHost';

// Several chats of the list are marked to be read, muted, archived or deleted together

type Counted = [one: string, few: string, many: string];

const POSITIVE = -1;
const FOR_ALL_FIELD = 1;
// Telegram stops an account that sends many requests at once
const REQUEST_GAP = 250;
const CHATS: Counted = ['чат', 'чата', 'чатов'];

const listeners = new Set<NoneToVoidFunction>();
const pluralRules = new Intl.PluralRules('ru');

let chosenIds: Set<string> | undefined;
let isArchiveShown = false;
// The main list lives on under the archive and goes on changing
const shownIds: Record<'main' | 'archive', string[]> = { main: [], archive: [] };

function update(newIds: Set<string> | undefined) {
  chosenIds = newIds;
  listeners.forEach((listener) => listener());
}

export function subscribeToChatSelection(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getChosenChats() {
  return chosenIds;
}

export function getCanChooseChat(chatId: string) {
  const global = getGlobal();
  const chat = selectChat(global, chatId);
  return Boolean(chat && !isChatCommunity(chat) && chatId !== global.currentUserId
    && chatId !== SERVICE_NOTIFICATIONS_USER_ID);
}

export function startChatSelection(chatId?: string) {
  update(new Set(chatId && getCanChooseChat(chatId) ? [chatId] : []));
}

export function stopChatSelection() {
  if (chosenIds) update(undefined);
}

export function toggleChosenChat(chatId: string) {
  if (!chosenIds || !getCanChooseChat(chatId)) return;
  const newIds = new Set(chosenIds);
  if (!newIds.delete(chatId)) newIds.add(chatId);
  update(newIds);
}

function getChoosableIds() {
  return shownIds[isArchiveShown ? 'archive' : 'main'].filter(getCanChooseChat);
}

export function getAreAllChosen() {
  const ids = getChoosableIds();
  return Boolean(ids.length) && ids.every((id) => chosenIds?.has(id));
}

export function toggleAllChats() {
  update(new Set(getAreAllChosen() ? [] : getChoosableIds()));
}

export function setShownChats(ids: string[], isArchive: boolean) {
  shownIds[isArchive ? 'archive' : 'main'] = ids;
  dropUnseen();
}

export function setIsArchiveShown(isShown: boolean) {
  isArchiveShown = isShown;
  dropUnseen();
}

// Nothing out of sight may be deleted
function dropUnseen() {
  if (!chosenIds?.size) return;
  const shown = new Set(getChoosableIds());
  const newIds = [...chosenIds].filter((id) => shown.has(id));
  if (newIds.length !== chosenIds.size) update(new Set(newIds));
}

export function formatCount(count: number, [one, few, many]: Counted) {
  const form = pluralRules.select(count);
  return `${count} ${form === 'one' ? one : form === 'few' ? few : many}`;
}

function finish(message: string) {
  stopChatSelection();
  getActions().showNotification({ message });
}

function takeChosenIds() {
  return [...(chosenIds || [])];
}

async function runForEach(ids: string[], action: (chatId: string) => void) {
  for (const [index, id] of ids.entries()) {
    if (index) await pause(REQUEST_GAP);
    action(id);
  }
}

export function readChosenChats() {
  const ids = takeChosenIds();
  const { markChatMessagesRead } = getActions();
  finish(`Прочитано: ${formatCount(ids.length, CHATS)}`);
  void runForEach(ids, (id) => markChatMessagesRead({ id }));
}

function getIsMuted(chatId: string) {
  const global = getGlobal();
  const chat = selectChat(global, chatId);
  return Boolean(chat && getIsChatMuted(
    chat, selectNotifyDefaults(global), selectNotifyException(global, chatId),
  ));
}

export function getAreChosenMuted() {
  return Boolean(chosenIds?.size) && [...chosenIds].every(getIsMuted);
}

export function toggleChosenMuted() {
  const ids = takeChosenIds();
  const areMuted = getAreChosenMuted();
  const { updateChatMutedState } = getActions();
  finish(`${areMuted ? 'Со звуком' : 'Без звука'}: ${formatCount(ids.length, CHATS)}`);
  void runForEach(ids.filter((id) => getIsMuted(id) === areMuted), (chatId) => {
    updateChatMutedState({ chatId, mutedUntil: areMuted ? UNMUTE_TIMESTAMP : MUTE_INDEFINITE_TIMESTAMP });
  });
}

export function archiveChosenChats(isFromArchive?: boolean) {
  const ids = takeChosenIds();
  const { toggleChatArchived } = getActions();
  finish(`${isFromArchive ? 'Из архива' : 'В архиве'}: ${formatCount(ids.length, CHATS)}`);
  void runForEach(ids, (id) => {
    const chat = selectChat(getGlobal(), id);
    if (chat && isChatArchived(chat) === Boolean(isFromArchive)) toggleChatArchived({ id });
  });
}

export async function deleteChosenChats() {
  const global = getGlobal();
  const actions = getActions();
  if (selectIsCurrentUserFrozen(global)) {
    actions.openFrozenAccountModal();
    return;
  }

  const ids = takeChosenIds();
  const people = ids.filter(isUserId);
  const groups = ids.filter((id) => !isUserId(id));
  const ownGroups = groups.filter((id) => selectChat(global, id)?.isOwner);
  const leftGroups = groups.filter((id) => !ownGroups.includes(id));
  const deletedIds = [...people, ...leftGroups];
  const withForAll = people.some((id) => !isUserBot(selectUser(global, id)!));

  const ownNote = ownGroups.length && `Твои группы и каналы (${ownGroups.length}) останутся: удалить их для всех `
    + 'можно только по одному.';
  if (!deletedIds.length) {
    if (ownNote) await showPluginDialog({ message: ownNote });
    return;
  }

  const { button, values } = await showPluginDialog({
    title: `Удалить ${formatCount(deletedIds.length, CHATS)}?`,
    message: [
      people.length && `Личные чаты: ${people.length}, вместе с перепиской.`,
      leftGroups.length && `Группы и каналы: ${leftGroups.length}, ты из них выйдешь.`,
      ownNote,
      'Вернуть их будет нельзя.',
    ].filter(Boolean).join('\n'),
    fields: withForAll ? [{ kind: 'check', id: FOR_ALL_FIELD, label: 'Удалить и у собеседников' }] : undefined,
    positive: 'Удалить',
    negative: 'Отмена',
  });
  if (button !== POSITIVE) return;

  const shouldDeleteForAll = Boolean(values?.[FOR_ALL_FIELD]);
  finish(`Удаляю ${formatCount(deletedIds.length, CHATS)}`);
  await runForEach(deletedIds, (chatId) => {
    const chat = selectChat(getGlobal(), chatId);
    if (!chat) return;
    if (isUserId(chatId)) {
      const user = selectUser(getGlobal(), chatId);
      actions.deleteHistory({ chatId, shouldDeleteForAll: shouldDeleteForAll && Boolean(user && !isUserBot(user)) });
    } else if (isChatBasicGroup(chat)) {
      actions.deleteHistory({ chatId, shouldDeleteForAll: false });
      actions.deleteChatUser({ chatId, userId: global.currentUserId! });
    } else {
      actions.leaveChannel({ chatId });
    }
  });
}
