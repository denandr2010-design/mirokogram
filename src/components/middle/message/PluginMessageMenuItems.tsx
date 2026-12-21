import { memo, useEffect } from '../../../lib/teact/teact';

import type { ApiMessage } from '../../../api/types';

import { clickPluginMenuItem, getPluginMenuItems, subscribeToPlugins } from '../../../plugins/pluginHost';

import useForceUpdate from '../../../hooks/useForceUpdate';

import MenuItem from '../../ui/MenuItem';

type OwnProps = {
  message: ApiMessage;
  onClose: NoneToVoidFunction;
};

const PluginMessageMenuItems = ({ message, onClose }: OwnProps) => {
  const forceUpdate = useForceUpdate();

  useEffect(() => subscribeToPlugins(forceUpdate), [forceUpdate]);

  const items = getPluginMenuItems().filter((item) => item.type === 'MESSAGE_CONTEXT_MENU');
  if (!items.length) return undefined;

  return (
    <>
      {items.map((item) => (
        <MenuItem
          key={`${item.pluginId}-${item.itemId}`}
          icon="bot-commands-filled"
          onClick={() => {
            clickPluginMenuItem(item, { chatId: message.chatId, messageId: message.id });
            onClose();
          }}
        >
          {item.text}
        </MenuItem>
      ))}
    </>
  );
};

export default memo(PluginMessageMenuItems);
