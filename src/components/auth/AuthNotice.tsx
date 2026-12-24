import { memo, useEffect } from '../../lib/teact/teact';

import {
  closeNewAddress, getIsNewAddressOffered, NEW_ADDRESS, openNewAddress, subscribeToNewAddress,
} from '../../plugins/newAddress';

import useForceUpdate from '../../hooks/useForceUpdate';

import NoticeStrip from '../common/NoticeStrip';

const AuthNotice = () => {
  const forceUpdate = useForceUpdate();
  useEffect(() => subscribeToNewAddress(forceUpdate), [forceUpdate]);

  if (!getIsNewAddressOffered()) return undefined;

  return (
    <NoticeStrip
      isAtTop
      text={`Новая ссылка: ${NEW_ADDRESS}`}
      action="Открыть"
      onAction={openNewAddress}
      onClose={closeNewAddress}
    />
  );
};

export default memo(AuthNotice);
