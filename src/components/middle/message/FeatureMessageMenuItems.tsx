import { memo } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiMessage } from '../../../api/types';
import type { IconName } from '../../../types/icons';

import { SERVICE_NOTIFICATIONS_USER_ID } from '../../../config';
import { copyTextToClipboard } from '../../../util/clipboard';
import { isUserId } from '../../../util/entities/ids';
import { openAiChat } from '../../../plugins/aiChat';
import { getIsFeatureOn } from '../../../plugins/features';
import { getEditVersions } from '../../../plugins/messageEdits';
import {
  countMessage, repeatMessage, saveMessage, showMessageDetails, speakMessage,
} from '../../../plugins/messageFeatures';
import { shareMessagePicture } from '../../../plugins/messagePicture';
import { transcribeMessage, translateMessage } from '../../../plugins/messageText';
import { hideSender, showEditHistory } from '../../../plugins/messageTools';

import MenuItem from '../../ui/MenuItem';

type OwnProps = {
  message: ApiMessage;
  canForward?: boolean;
  onClose: NoneToVoidFunction;
};

const FeatureMessageMenuItems = ({ message, canForward, onClose }: OwnProps) => {
  const hasText = Boolean(message.content.text?.text);

  const canTranscribe = Boolean(message.content.voice) && !message.content.ttlSeconds;

  const canHideSender = !message.isOutgoing && Boolean(message.senderId) && isUserId(message.senderId)
    && message.senderId !== SERVICE_NOTIFICATIONS_USER_ID;

  function copyId(id: string) {
    copyTextToClipboard(id);
    getActions().showNotification({ message: 'ID скопирован' });
  }

  const items: [key: string, icon: IconName, title: string, isAvailable: boolean, onClick: NoneToVoidFunction][] = [
    ['menuSave', 'saved-messages', 'В Избранное', Boolean(canForward), () => saveMessage(message)],
    ['menuRepeat', 'reload', 'Повторить', hasText && Boolean(canForward), () => repeatMessage(message)],
    ['menuCopyId', 'hashtag', 'Скопировать ID', true, () => copyId(String(message.id))],
    ['menuCopySender', 'user', 'ID отправителя', Boolean(message.senderId), () => copyId(message.senderId!)],
    ['menuSpeak', 'speaker', 'Прочитать вслух', hasText, () => speakMessage(message)],
    ['menuStats', 'sort-by-number', 'Слова и символы', hasText, () => countMessage(message)],
    ['menuTranslate', 'language', 'Перевести', hasText, () => translateMessage(message)],
    ['menuPicture', 'media', 'Картинкой', hasText && Boolean(canForward), () => shareMessagePicture(message)],
    ['menuAi', 'ai', 'Спросить ИИ', hasText, () => openAiChat(message.content.text!.text)],
    ['menuTranscribe', 'transcribe', 'Расшифровать', canTranscribe, () => transcribeMessage(message)],
    ['menuHideSender', 'delete-user', 'Теневой бан', canHideSender, () => hideSender(message)],
    ['menuDetails', 'info', 'Подробности', true, () => showMessageDetails(message)],
  ];

  const shownItems = items.filter(([key, , , isAvailable]) => isAvailable && getIsFeatureOn(key));

  return (
    <>
      {getEditVersions(message.chatId, message.id) && (
        <MenuItem
          icon="edit"
          onClick={() => {
            void showEditHistory(message);
            onClose();
          }}
        >
          История правок
        </MenuItem>
      )}
      {shownItems.map(([key, icon, title, , onClick]) => (
        <MenuItem
          key={key}
          icon={icon}
          onClick={() => {
            onClick();
            onClose();
          }}
        >
          {title}
        </MenuItem>
      ))}
    </>
  );
};

export default memo(FeatureMessageMenuItems);
