import { memo, useEffect, useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { loadLastPushTime, sendTestPush, TEST_PUSH_DELAY } from '../../../plugins/pushRelay';

import useLastCallback from '../../../hooks/useLastCallback';

import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';

const PushCheckRow = () => {
  const { showNotification } = getActions();
  const [lastPushAt, setLastPushAt] = useState<number | undefined>();

  useEffect(() => {
    void loadLastPushTime().then(setLastPushAt);
  }, []);

  const handleClick = useLastCallback(async () => {
    const isSent = await sendTestPush().catch(() => false);
    showNotification({
      message: isSent ? `Сверни приложение: через ${TEST_PUSH_DELAY} секунд придёт пробное`
        : 'Не отправилось. Выключи и включи уведомления выше и попробуй ещё раз',
    });
  });

  return (
    <Row
      before={<RowIcon name="notifications-filled" color="red" />}
      title="Проверить уведомления"
      subtitle={lastPushAt ? `Последнее от Telegram: ${new Date(lastPushAt).toLocaleString()}`
        : 'Telegram ещё ничего не присылал на этот телефон'}
      dividerInset={RowDividerInset.IconCompact}
      onClick={handleClick}
    />
  );
};

export default memo(PushCheckRow);
