import { memo, useEffect } from '../../../lib/teact/teact';

import {
  askForNotifications, getNativeStatus, setIsLinkOn, subscribeToBackground,
} from '../../../plugins/nativeApp/background';
import { callNative, getNativeInfo } from '../../../plugins/nativeApp/bridge';

import useForceUpdate from '../../../hooks/useForceUpdate';

import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import SwitchField from '../../gili/templates/SwitchField';
import AppUpdateRow from './AppUpdateRow';

const AndroidAppSettings = () => {
  const forceUpdate = useForceUpdate();
  useEffect(() => subscribeToBackground(forceUpdate), [forceUpdate]);

  const status = getNativeStatus();
  const { version, android, model } = getNativeInfo();

  return (
    <>
      <IslandTitle>Когда приложение закрыто</IslandTitle>
      <Island>
        <SwitchField
          label="Держать связь"
          checked={Boolean(status?.isLinkOn)}
          onChange={(isChecked) => setIsLinkOn(isChecked)}
        />
        <Row
          before={<RowIcon name="notifications-filled" color="red" />}
          title="Уведомления"
          subtitle="Разрешение телефона"
          after={status?.hasNotifications ? 'Включены' : 'Включить'}
          afterClassName="settings-item__current-value"
          dividerInset={RowDividerInset.IconCompact}
          onClick={status?.hasNotifications ? () => callNative('openNotificationSettings') : askForNotifications}
        />
        <Row
          before={<RowIcon name="animations-filled" color="orange" />}
          title="Работа без ограничений"
          subtitle="Чтобы телефон не усыплял приложение"
          after={status?.isBatteryFree ? 'Разрешена' : 'Разрешить'}
          afterClassName="settings-item__current-value"
          dividerInset={RowDividerInset.IconCompact}
          onClick={() => callNative('askBattery')}
        />
      </Island>
      <IslandDescription>
        Со связью сообщения и звонки приходят сразу, а из уведомления можно ответить. Без неё батарея тратится меньше,
        но новое появится, только когда откроешь Mirokogram.
      </IslandDescription>

      <IslandTitle>Обновления</IslandTitle>
      <Island>
        <AppUpdateRow />
      </Island>
      <IslandDescription>
        {`Mirokogram ${version}, Android ${android}, ${model}.`}
        {' '}
        Проверяет обновления сам и скачивает только то, что изменилось.
      </IslandDescription>
    </>
  );
};

export default memo(AndroidAppSettings);
