import { getActions } from '../global';

import { IS_IOS } from './browser/windowEnvironment';

export function applyMessageTextSize(size: number) {
  const { style } = document.documentElement;
  style.setProperty('--composer-text-size', `${Math.max(size, IS_IOS ? 16 : 15)}px`);
  style.setProperty('--message-meta-height', `${Math.floor(size * 1.25)}px`);
  style.setProperty('--message-text-size', `${size}px`);
  document.documentElement.setAttribute('data-message-text-size', size.toString());

  getActions().setSharedSettingOption({ messageTextSize: size });
}
