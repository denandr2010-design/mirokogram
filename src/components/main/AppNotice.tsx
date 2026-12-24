import { memo, useEffect } from '../../lib/teact/teact';
import { getActions } from '../../global';

import {
  getIsAppUpdateReady, initAppUpdate, installAppUpdate, skipAppUpdate, subscribeToAppUpdate,
} from '../../plugins/appUpdate';
import {
  acceptPushOffer, answerPushOffer, getIsPushOffered, subscribeToPushOffer,
} from '../../plugins/pushOffer';
import { sendTestPush, TEST_PUSH_DELAY } from '../../plugins/pushRelay';

import useForceUpdate from '../../hooks/useForceUpdate';
import useLastCallback from '../../hooks/useLastCallback';

import Icon from '../common/icons/Icon';

import styles from './AppNotice.module.scss';

type OwnProps = {
  isSynced?: boolean;
};

const AppNotice = ({ isSynced }: OwnProps) => {
  const { showNotification } = getActions();
  const forceUpdate = useForceUpdate();

  useEffect(initAppUpdate, []);
  useEffect(() => subscribeToAppUpdate(forceUpdate), [forceUpdate]);
  useEffect(() => subscribeToPushOffer(forceUpdate), [forceUpdate]);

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

  if (isSynced && getIsPushOffered()) {
    return renderNotice('Присылать сообщения, когда приложение закрыто?', 'Да', handleAcceptPush, answerPushOffer);
  }

  return undefined;
};

function renderNotice(text: string, action: string, onAction: NoneToVoidFunction, onClose: NoneToVoidFunction) {
  return (
    <div className={styles.root} role="status" key={text}>
      <div className={styles.text}>{text}</div>
      <button type="button" className={styles.action} onClick={onAction}>{action}</button>
      <button type="button" className={styles.close} aria-label="Закрыть" onClick={onClose}>
        <Icon name="close" />
      </button>
    </div>
  );
}

export default memo(AppNotice);
