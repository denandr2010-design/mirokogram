import { memo, useEffect } from '../../lib/teact/teact';
import { getActions } from '../../global';

import {
  getIsAppUpdateReady, initAppUpdate, installAppUpdate, skipAppUpdate, subscribeToAppUpdate,
} from '../../plugins/appUpdate';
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
  useEffect(() => subscribeToNewAddress(forceUpdate), [forceUpdate]);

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
    return renderNotice('Вышла новая версия', 'Обновить', installAppUpdate, skipAppUpdate);
  }

  if (getIsNewAddressOffered()) {
    return renderNotice(`Новая ссылка: ${NEW_ADDRESS}`, 'Подробнее', explainNewAddress, closeNewAddress);
  }

  if (isSynced && getIsPushOffered()) {
    return renderNotice('Присылать сообщения, когда приложение закрыто?', 'Да', handleAcceptPush, answerPushOffer);
  }

  return undefined;
};

function renderNotice(text: string, action: string, onAction: NoneToVoidFunction, onClose: NoneToVoidFunction) {
  return <NoticeStrip key={text} text={text} action={action} onAction={onAction} onClose={onClose} />;
}

export default memo(AppNotice);
