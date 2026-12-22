import { memo, useEffect } from '../../lib/teact/teact';

import { getGlobal } from '../../global';

import { selectChatMessage } from '../../global/selectors';
import { isUserId } from '../../util/entities/ids';
import {
  clickPluginMenuItem, getPluginMenuItems, type PluginMenuItem, subscribeToPlugins,
} from '../../plugins/pluginHost';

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

  const message = chatId && messageId ? selectChatMessage(getGlobal(), chatId, messageId) : undefined;
  const getIsFitting = ({ type, when }: PluginMenuItem) => (
    types.includes(type)
    && (when !== 'edited' || message?.isEdited)
    && (when !== 'incoming' || (message && !message.isOutgoing && message.senderId && isUserId(message.senderId)))
  );

  return getPluginMenuItems().filter(getIsFitting).map((item) => (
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
