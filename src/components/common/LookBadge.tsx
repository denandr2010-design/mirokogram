import { memo, useEffect } from '../../lib/teact/teact';
import { getActions, getGlobal } from '../../global';

import buildClassName from '../../util/buildClassName';
import { subscribeToFeatures } from '../../plugins/features';
import { getIsLookHidden } from '../../plugins/looks/guard';
import {
  banLook, getBadge, getHasLook, getIsStoreOwner, getOwnerId, removeLook, subscribeToLooks, toggleHidden,
} from '../../plugins/looks/sharedLooks';
import { askInDialog, showPluginDialog } from '../../plugins/pluginHost';

import useForceUpdate from '../../hooks/useForceUpdate';
import useLastCallback from '../../hooks/useLastCallback';

import styles from './LookBadge.module.scss';

type OwnProps = {
  userId: string;
  name?: string;
  isInteractive?: boolean;
};

const LookBadge = ({ userId, name, isInteractive }: OwnProps) => {
  const { showNotification, openChatWithDraft, toggleChatInfo } = getActions();

  const forceUpdate = useForceUpdate();
  useEffect(() => subscribeToLooks(forceUpdate), [forceUpdate]);
  useEffect(() => subscribeToFeatures(forceUpdate), [forceUpdate]);

  const badge = getBadge(userId);

  const moderate = async (question: string, positive: string, action: () => Promise<void>, doneText: string) => {
    if (!await askInDialog(question, positive)) return;
    try {
      await action();
      showNotification({ message: doneText });
    } catch (err) {
      showNotification({ message: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleClick = useLastCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    const message = badge === 'owner' ? `${name} — создатель Mirokogram` : `${name} пользуется Mirokogram`;
    if (userId === getGlobal().currentUserId || !getHasLook(userId)) {
      showNotification({ message });
      return;
    }

    const ownerId = getOwnerId();
    const actions: [title: string, action: NoneToVoidFunction][] = [
      [getIsLookHidden(userId) ? 'Показывать оформление' : 'Скрыть оформление у меня', () => toggleHidden(userId)],
    ];
    if (getIsStoreOwner()) {
      actions.push(['Убрать оформление у всех', () => moderate(
        `Оформление ${name} удалится из общей группы. Человек сможет отправить новое.`,
        'Убрать',
        () => removeLook(userId),
        'Оформление убрано у всех',
      )], ['Заблокировать', () => moderate(
        `${name} больше не сможет делиться оформлением, а старое удалится. Разблокировать можно в настройках группы `
        + 'Mirokogram Looks.',
        'Заблокировать',
        () => banLook(userId),
        'Заблокирован, оформление убрано',
      )]);
    } else if (ownerId && ownerId !== userId) {
      actions.push(['Пожаловаться', () => {
        toggleChatInfo({ force: false }, { forceSyncOnIOs: true });
        openChatWithDraft({
          chatId: ownerId, text: { text: `Жалоба на оформление в Mirokogram: ${name}, ID ${userId}. Причина: ` },
        });
      }]);
    }
    const { item } = await showPluginDialog({ message, items: actions.map(([title]) => title), negative: 'Закрыть' });
    if (item !== undefined) actions[item][1]();
  });

  if (!badge) return undefined;

  const isOwner = badge === 'owner';
  return (
    <span
      className={buildClassName(styles.root, isOwner && styles.owner)}
      role={isInteractive ? 'button' : 'img'}
      aria-label={isOwner ? 'Создатель Mirokogram' : 'Пользователь Mirokogram'}
      onClick={isInteractive ? handleClick : undefined}
    />
  );
};

export default memo(LookBadge);
