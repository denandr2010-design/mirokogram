import { memo, useEffect } from '../../lib/teact/teact';
import { getActions, getGlobal } from '../../global';

import buildClassName from '../../util/buildClassName';
import { subscribeToFeatures } from '../../plugins/features';
import { getIsLookHidden } from '../../plugins/looks/guard';
import {
  type BadgeType,
  banLook, getBadge, getHasLook, getIsStoreOwner, getIsTester, getOwnerId, removeLook, subscribeToLooks, toggleHidden,
} from '../../plugins/looks/sharedLooks';
import { getCanMakeTester, toggleTester } from '../../plugins/looks/testers';
import { askInDialog, showPluginDialog } from '../../plugins/pluginHost';

import useForceUpdate from '../../hooks/useForceUpdate';
import useLastCallback from '../../hooks/useLastCallback';

import styles from './LookBadge.module.scss';

type OwnProps = {
  userId: string;
  name?: string;
  isInteractive?: boolean;
};

const BADGE_TITLES: Record<BadgeType, string> = {
  user: 'Пользователь Mirokogram', tester: 'Тестер Mirokogram', owner: 'Создатель Mirokogram',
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
    const message = badge === 'owner' ? `${name} — создатель Mirokogram`
      : badge === 'tester' ? `${name} — тестер Mirokogram` : `${name} пользуется Mirokogram`;
    const hasLook = getHasLook(userId);
    const canMakeTester = getCanMakeTester(userId);
    if (userId === getGlobal().currentUserId || (!hasLook && !canMakeTester)) {
      showNotification({ message });
      return;
    }

    const ownerId = getOwnerId();
    const actions: [title: string, action: NoneToVoidFunction][] = [];
    if (canMakeTester) {
      actions.push([
        getIsTester(userId) ? 'Забрать значок тестера' : 'Выдать значок тестера', () => void toggleTester(userId),
      ]);
    }
    if (hasLook) {
      actions.push([
        getIsLookHidden(userId) ? 'Показывать оформление' : 'Скрыть оформление у меня', () => toggleHidden(userId),
      ]);
    }
    if (hasLook && getIsStoreOwner()) {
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
    } else if (hasLook && ownerId && ownerId !== userId) {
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

  return (
    <span
      className={buildClassName('mg-look-badge', styles.root, styles[badge])}
      role={isInteractive ? 'button' : 'img'}
      aria-label={BADGE_TITLES[badge]}
      onClick={isInteractive ? handleClick : undefined}
    />
  );
};

export default memo(LookBadge);
