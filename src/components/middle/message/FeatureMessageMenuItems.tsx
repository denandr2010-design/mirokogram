import { memo } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiMessage } from '../../../api/types';
import type { IconName } from '../../../types/icons';

import { copyTextToClipboard } from '../../../util/clipboard';
import { openAiChat } from '../../../plugins/aiChat';
import { getIsFeatureOn } from '../../../plugins/features';
import {
  countMessage, repeatMessage, saveMessage, showMessageDetails, speakMessage,
} from '../../../plugins/messageFeatures';
import { shareMessagePicture } from '../../../plugins/messagePicture';
import { transcribeMessage, translateMessage } from '../../../plugins/messageText';

import MenuItem from '../../ui/MenuItem';

type OwnProps = {
  message: ApiMessage;
  canForward?: boolean;
  onClose: NoneToVoidFunction;
};

const FeatureMessageMenuItems = ({ message, canForward, onClose }: OwnProps) => {
  const hasText = Boolean(message.content.text?.text);

  const canTranscribe = Boolean(message.content.voice) && !message.content.ttlSeconds;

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
    ['menuDetails', 'info', 'Подробности', true, () => showMessageDetails(message)],
  ];

  const shownItems = items.filter(([key, , , isAvailable]) => isAvailable && getIsFeatureOn(key));

  return (
    <>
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
