import { memo, useEffect } from '../../../lib/teact/teact';

import type { IconName } from '../../../types/icons';

import buildClassName from '../../../util/buildClassName';
import captureEscKeyListener from '../../../util/captureEscKeyListener';
import {
  archiveChosenChats, deleteChosenChats, getAreAllChosen, getAreChosenMuted, readChosenChats, setIsArchiveShown,
  stopChatSelection, toggleAllChats, toggleChosenMuted,
} from '../../../plugins/chatSelection';

import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useChatSelection from './hooks/useChatSelection';

import Icon from '../../common/icons/Icon';

import styles from './ChatSelectionBar.module.scss';

type OwnProps = {
  isActive?: boolean;
  isArchive?: boolean;
  /** The title of the list has the count and these buttons */
  isTitleShown?: boolean;
};

const ChatSelectionBar = ({ isActive, isArchive, isTitleShown }: OwnProps) => {
  const chosenIds = useChatSelection();
  const isOpen = Boolean(isActive && chosenIds);
  const count = useCurrentOrPrev(chosenIds, true)?.size || 0;
  const areMuted = getAreChosenMuted();

  useEffect(() => (isOpen ? captureEscKeyListener(stopChatSelection) : undefined), [isOpen]);
  useEffect(() => {
    if (!isActive) return undefined;
    if (isArchive) setIsArchiveShown(true);
    return () => {
      stopChatSelection();
      if (isArchive) setIsArchiveShown(false);
    };
  }, [isActive, isArchive]);

  const buttons: [icon: IconName, title: string, onClick: NoneToVoidFunction, className?: string][] = [
    ['readchats', 'Прочитать', readChosenChats],
    [areMuted ? 'unmute' : 'mute', areMuted ? 'Со звуком' : 'Без звука', toggleChosenMuted],
    [isArchive ? 'unarchive' : 'archive', isArchive ? 'Вернуть' : 'В архив', () => archiveChosenChats(isArchive)],
    ['delete', 'Удалить', () => void deleteChosenChats(), styles.danger],
  ];

  return (
    <div className={buildClassName(styles.root, isOpen && styles.open)} aria-hidden={!isOpen} inert={!isOpen}>
      {!isTitleShown && (
        <div className={styles.head}>
          <button type="button" className={styles.link} onClick={toggleAllChats}>
            {isOpen && getAreAllChosen() ? 'Снять все' : 'Все'}
          </button>
          <span className={styles.count}>{`Выбрано: ${count}`}</span>
          <button type="button" className={styles.link} onClick={stopChatSelection}>Готово</button>
        </div>
      )}
      <div className={styles.row}>
        {buttons.map(([icon, title, onClick, className]) => (
          <button
            key={icon}
            type="button"
            className={buildClassName(styles.action, className)}
            disabled={!count}
            onClick={onClick}
          >
            <Icon name={icon} className={styles.icon} />
            <span className={styles.title}>{title}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export default memo(ChatSelectionBar);
