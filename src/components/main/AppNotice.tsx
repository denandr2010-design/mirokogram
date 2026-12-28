import { memo, useEffect } from '../../lib/teact/teact';
import { getActions } from '../../global';

import {
  closeAndroidOffer, downloadAndroidApp, getIsAndroidAppOffered, subscribeToAndroidOffer,
} from '../../plugins/androidOffer';
import {
  getIsAppUpdateReady, initAppUpdate, installAppUpdate, skipAppUpdate, subscribeToAppUpdate,
} from '../../plugins/appUpdate';
import {
  acceptBadgeOffer, closeBadgeOffer, getIsBadgeOffered, subscribeToBadgeOffer,
} from '../../plugins/looks/badgeOffer';
import { subscribeToLooks } from '../../plugins/looks/sharedLooks';
import {
  acceptBackgroundOffer, answerBackgroundOffer, getIsBackgroundOffered, subscribeToBackground,
} from '../../plugins/nativeApp/background';
import { IS_NATIVE_APP } from '../../plugins/nativeApp/bridge';
import { describeNativeUpdate, getIsNativeUpdateBusy } from '../../plugins/nativeApp/nativeUpdate';
import {
  closeNewAddress, getIsNewAddressOffered, NEW_ADDRESS, subscribeToNewAddress,
} from '../../plugins/newAddress';
import { explainNewAddress } from '../../plugins/newAddressDialog';
import {
  acceptPushOffer, answerPushOffer, getIsPushOffered, subscribeToPushOffer,
} from '../../plugins/pushOffer';
import { sendTestPush, TEST_PUSH_DELAY } from '../../plugins/pushRelay';

import useForceUpdate from '../../hooks/useForceUpdate';
import useLastCallback from '../../hooks/useLastCallback';

import NoticeStrip from '../common/NoticeStrip';

type OwnProps = {
  isSynced?: boolean;
};

const AppNotice = ({ isSynced }: OwnProps) => {
  const { showNotification } = getActions();
  const forceUpdate = useForceUpdate();

  useEffect(initAppUpdate, []);
  useEffect(() => subscribeToAppUpdate(forceUpdate), [forceUpdate]);
  useEffect(() => subscribeToPushOffer(forceUpdate), [forceUpdate]);
  useEffect(() => subscribeToAndroidOffer(forceUpdate), [forceUpdate]);
  useEffect(() => subscribeToBackground(forceUpdate), [forceUpdate]);
  useEffect(() => subscribeToNewAddress(forceUpdate), [forceUpdate]);
  useEffect(() => subscribeToBadgeOffer(forceUpdate), [forceUpdate]);
  useEffect(() => subscribeToLooks(forceUpdate), [forceUpdate]);

  const handleAcceptPush = useLastCallback(async () => {
    const isRegistered = await acceptPushOffer().catch(() => false);
    const isTestSent = isRegistered && await sendTestPush().catch(() => false);
    showNotification({
      message: isTestSent ? `Готово. Сверни приложение: через ${TEST_PUSH_DELAY} секунд придёт пробное`
        : isRegistered ? 'Готово, сообщения будут приходить, даже когда Mirokogram закрыт'
          : 'Включить не вышло. Попробуй ещё раз в «Настройки → Уведомления»',
    });
  });

  if (getIsAppUpdateReady()) {
    const isBusy = IS_NATIVE_APP && getIsNativeUpdateBusy();
    return renderNotice(
      IS_NATIVE_APP ? describeNativeUpdate() : 'Вышла новая версия',
      isBusy ? 'Скрыть' : 'Обновить', isBusy ? skipAppUpdate : installAppUpdate, skipAppUpdate,
    );
  }

  if (getIsNewAddressOffered()) {
    return renderNotice(`Новая ссылка: ${NEW_ADDRESS}`, 'Подробнее', explainNewAddress, closeNewAddress);
  }

  if (isSynced && getIsAndroidAppOffered()) {
    return renderNotice(
      'Вышло приложение для Android: быстрее и с уведомлениями', 'Скачать', downloadAndroidApp, closeAndroidOffer,
    );
  }

  if (isSynced && getIsBackgroundOffered()) {
    return renderNotice(
      'Телефон может усыплять Mirokogram, и сообщения будут опаздывать', 'Разрешить фон',
      acceptBackgroundOffer, answerBackgroundOffer,
    );
  }

  if (isSynced && getIsPushOffered()) {
    return renderNotice('Присылать сообщения, когда приложение закрыто?', 'Да', handleAcceptPush, answerPushOffer);
  }

  if (isSynced && getIsBadgeOffered()) {
    return renderNotice('Показать другим галку Mirokogram у твоего имени?', 'Да', acceptBadgeOffer, closeBadgeOffer);
  }

  return undefined;
};

function renderNotice(text: string, action: string, onAction: NoneToVoidFunction, onClose: NoneToVoidFunction) {
  return <NoticeStrip text={text} action={action} onAction={onAction} onClose={onClose} />;
}

export default memo(AppNotice);
