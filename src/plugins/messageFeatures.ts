import { getActions, getGlobal } from '../global';

import type { ApiMessage, ApiMessageEntity } from '../api/types';
import { ApiMessageEntityTypes } from '../api/types';

import {
  selectAllowedMessageActionsSlow, selectChat, selectChatLastMessageId, selectChatMessage, selectCurrentMessageList,
} from '../global/selectors';
import { copyTextToClipboard } from '../util/clipboard';
import { getFeatureText, getIsFeatureOn, transformOutgoingText } from './features';
import { askInDialog, showPluginDialog } from './pluginHost';

let isConfirmed = false;

// Returns `false` and runs `action` later if the question has to be answered first
export function confirmFeature(key: string, question: string, positive: string, action: NoneToVoidFunction) {
  if (isConfirmed || !getIsFeatureOn(key)) return true;
  void askInDialog(question, positive).then((isAllowed) => {
    if (!isAllowed) return;
    isConfirmed = true;
    try {
      action();
    } finally {
      isConfirmed = false;
    }
  });
  return false;
}

export function applyOutgoingFeatures(text: string, entities?: ApiMessageEntity[]) {
  // Text with formatting is left alone: replacements would shift the positions of the entities
  const newText = entities?.length ? text : transformOutgoingText(text);
  const style = getFeatureText('textStyle');
  const newEntities = !entities?.length && style && !/^[./]\S/.test(newText)
    ? [{ type: style, offset: 0, length: newText.length } as ApiMessageEntity] : entities;
  return { text: newText, entities: newEntities };
}

// A deleted message can't be replied to, so its text goes above the answer as a folded quote
export function prependQuote(quote: string, text: string, entities: ApiMessageEntity[] = []) {
  const shift = quote.length + 1;
  return {
    text: `${quote}\n${text}`,
    entities: [
      {
        type: ApiMessageEntityTypes.Blockquote, offset: 0, length: quote.length, canCollapse: true,
      } as ApiMessageEntity,
      ...entities.map((entity) => ({ ...entity, offset: entity.offset + shift })),
    ],
  };
}

export function copyMessageText(message: ApiMessage) {
  const text = message.content.text?.text;
  if (!text) return;
  copyTextToClipboard(text);
  getActions().showNotification({ message: 'Текст скопирован' });
}

export function saveMessage(message: ApiMessage) {
  const { openForwardMenu, forwardToSavedMessages } = getActions();
  openForwardMenu({ fromChatId: message.chatId, messageIds: [message.id] });
  forwardToSavedMessages({});
  getActions().showNotification({ message: 'Сохранено в Избранное' });
}

export function repeatMessage(message: ApiMessage) {
  const global = getGlobal();
  const chat = selectChat(global, message.chatId);
  const { text, entities } = message.content.text || {};
  if (!chat || !text) return;
  getActions().sendMessages({
    sendParams: [{ chat, text, entities, lastMessageId: selectChatLastMessageId(global, chat.id) }],
  });
}

export function speakMessage(message: ApiMessage) {
  const text = message.content.text?.text;
  if (!text || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = /[а-яё]/i.test(text) ? 'ru-RU' : 'en-US';
  window.speechSynthesis.speak(utterance);
}

export function countMessage(message: ApiMessage) {
  const text = message.content.text?.text || '';
  const words = text.match(/[\p{L}\d]+/gu)?.length || 0;
  getActions().showNotification({ message: `Слов: ${words}, символов: ${Array.from(text).length}` });
}

export function showMessageDetails(message: ApiMessage) {
  const formatDate = (date?: number) => (date ? new Date(date * 1000).toLocaleString() : undefined);
  const { video, document, audio, photo } = message.content;
  const file = video || document || audio;
  const size = file && 'size' in file ? file.size : undefined;
  const rows: [string, unknown][] = [
    ['ID', message.id],
    ['Чат', message.chatId],
    ['Отправитель', message.senderId],
    ['Отправлено', formatDate(message.date)],
    ['Изменено', message.isEdited ? formatDate(message.editDate) : undefined],
    ['Переслано, исходная дата', formatDate(message.forwardInfo?.date)],
    ['Просмотры', message.viewsCount],
    ['Пересылки', message.forwardsCount],
    ['Файл', file && 'fileName' in file ? file.fileName : undefined],
    ['Тип', file && 'mimeType' in file ? file.mimeType : undefined],
    ['Размер', size ? `${(size / 1024 / 1024).toFixed(2)} МБ` : undefined],
    ['Фото', photo ? `${photo.sizes.at(-1)?.width}×${photo.sizes.at(-1)?.height}` : undefined],
    ['Видео', video?.width ? `${video.width}×${video.height}` : undefined],
  ];
  const text = rows.filter(([, value]) => value !== undefined).map(([name, value]) => `${name}: ${String(value)}`)
    .join('\n');
  void showPluginDialog({
    title: 'Подробности', message: text, positive: 'Закрыть', neutral: 'Скопировать',
  }).then(({ button }) => {
    if (button === -3) copyTextToClipboard(text);
  });
}

export function runDoubleTapFeature(chatId: string, messageId: number, canReply?: boolean) {
  const global = getGlobal();
  const message = selectChatMessage(global, chatId, messageId);
  const action = (message?.isOutgoing && getFeatureText('doubleTapOwn')) || getFeatureText('doubleTap');
  if (!action || action === 'reaction') return false;
  if (!message) return true;

  switch (action) {
    case 'edit': {
      const { threadId } = selectCurrentMessageList(global) || {};
      if (threadId && selectAllowedMessageActionsSlow(global, message, threadId).canEdit) {
        getActions().startEditingMessage({ messageId });
      } else {
        getActions().showNotification({ message: 'Это сообщение уже не изменить' });
      }
      break;
    }
    case 'delete':
      getActions().openDeleteMessageModal({ chatId, messageIds: [messageId] });
      break;
    case 'forward':
      if (!selectChat(global, chatId)?.isProtected) {
        getActions().openForwardMenu({ fromChatId: chatId, messageIds: [messageId] });
      }
      break;
    case 'reply':
      if (canReply) {
        getActions().updateDraftReplyInfo({
          replyToMsgId: messageId, replyToPeerId: undefined, quoteText: undefined, quoteOffset: undefined,
        });
      }
      break;
    case 'copy':
      if (!selectChat(getGlobal(), chatId)?.isProtected) copyMessageText(message);
      break;
    case 'save':
      if (!selectChat(getGlobal(), chatId)?.isProtected) saveMessage(message);
      break;
    case 'repeat':
      if (!selectChat(getGlobal(), chatId)?.isProtected) repeatMessage(message);
      break;
  }
  return true;
}
