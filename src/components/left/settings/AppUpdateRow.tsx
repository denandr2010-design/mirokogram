import { memo, useEffect } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import {
  type AppUpdateState, checkAppUpdate, getIsAppUpdateReady, installAppUpdate, subscribeToAppUpdate,
} from '../../../plugins/appUpdate';
import { IS_NATIVE_APP } from '../../../plugins/nativeApp/bridge';
import {
  describeNativeUpdate, getIsNativeUpdateBusy, getNativeUpdate, subscribeToNativeUpdate,
} from '../../../plugins/nativeApp/nativeUpdate';
import { getRestarts } from '../../../plugins/restartLog';

import useFlag from '../../../hooks/useFlag';
import useForceUpdate from '../../../hooks/useForceUpdate';
import useLastCallback from '../../../hooks/useLastCallback';

import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
};
const TIME_FORMAT: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
const MAX_RESTARTS = 4;
const MESSAGES: Record<Exclude<AppUpdateState, 'ready'>, string> = {
  latest: 'У тебя последняя версия',
  late: 'Новая версия вот-вот появится. Попробуй через пару минут',
  failed: 'Проверить не вышло. Посмотри, есть ли интернет',
};

function describeRestarts() {
  const restarts = getRestarts().slice(-MAX_RESTARTS).map(({ at, isByPhone }) => (
    `${new Date(at).toLocaleTimeString('ru', TIME_FORMAT)} (${isByPhone ? 'телефон' : 'страница'})`
  ));
  return restarts.length ? `. Перезапуски за сутки: ${restarts.join(', ')}` : '';
}

const AppUpdateRow = () => {
  const { showNotification } = getActions();
  const [isChecking, markChecking, unmarkChecking] = useFlag();
  const forceUpdate = useForceUpdate();

  useEffect(() => subscribeToAppUpdate(forceUpdate), [forceUpdate]);
  useEffect(() => subscribeToNativeUpdate(forceUpdate), [forceUpdate]);

  const native = getNativeUpdate();
  const isNativeBusy = IS_NATIVE_APP && getIsNativeUpdateBusy();

  const handleClick = useLastCallback(async () => {
    if (isChecking || isNativeBusy) return;
    markChecking();
    const state = await checkAppUpdate();
    unmarkChecking();
    if (state === 'ready') installAppUpdate();
    else showNotification({ message: `${MESSAGES[state]}${describeRestarts()}` });
  });

  const version = new Date(BUILD_TIME).toLocaleString('ru', DATE_FORMAT);

  return (
    <Row
      before={<RowIcon name="reload" color="green" />}
      title="Обновление"
      subtitle={isNativeBusy || native.kind ? describeNativeUpdate() : 'Проверить, нет ли новой версии'}
      after={isChecking ? 'Проверяю…' : getIsAppUpdateReady() ? 'Вышла новая' : version}
      afterClassName="settings-item__current-value"
      dividerInset={RowDividerInset.IconCompact}
      onClick={handleClick}
      testId="settings-update"
    />
  );
};

export default memo(AppUpdateRow);
