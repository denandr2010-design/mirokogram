import { memo, useEffect } from '../../lib/teact/teact';

import { clickPluginMenuItem, getPluginMenuItems, subscribeToPlugins } from '../../plugins/pluginHost';

import useForceUpdate from '../../hooks/useForceUpdate';

import MenuItem from '../ui/MenuItem';

type OwnProps = {
  types: string[];
  chatId?: string;
  messageId?: number;
  onClick?: NoneToVoidFunction;
};

const PluginMenuItems = ({
  types, chatId, messageId, onClick,
}: OwnProps) => {
  const forceUpdate = useForceUpdate();

  useEffect(() => subscribeToPlugins(forceUpdate), [forceUpdate]);

  return getPluginMenuItems().filter(({ type }) => types.includes(type)).map((item) => (
    <MenuItem
      key={`${item.pluginId}-${item.itemId}`}
      icon="bot-commands-filled"
      onClick={() => {
        clickPluginMenuItem(item, { chatId, messageId });
        onClick?.();
      }}
    >
      {item.text}
    </MenuItem>
  ));
};

export default memo(PluginMenuItems);
