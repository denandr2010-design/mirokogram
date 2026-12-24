import type { ApiChat, ApiMessage } from '../api/types';
import type { GlobalState } from '../global/types';
import type { ThreadId } from '../types';

import { MOBILE_SCREEN_MAX_WIDTH } from '../config';
import {
  isChatArchived, isChatChannel, isChatGroup, isUserBot,
} from '../global/helpers';
import { selectCurrentMessageList, selectTabState, selectUser } from '../global/selectors';
import { IS_ANDROID } from '../util/browser/windowEnvironment';
import { isUserId } from '../util/entities/ids';
import { getServerTime } from '../util/serverTime';
import { getFeatureText, getIsFeatureOn } from './features';

// New messages of other chats over the open app, in place of the notifications of the system

export type InAppBanner = {
  key: string;
  title: string;
  topicTitle?: string;
  body: string;
  chatId?: string;
  messageId?: number;
  threadId?: ThreadId;
  /** Belongs to another account, whose chats aren't loaded here */
  accountSlot?: number;
};
export type BannerAction = '' | 'reaction' | 'open' | 'none';

// A page that was asleep gets at once everything it missed
const MAX_AGE = 30;
// The hardware of a phone tells a stronger vibration by its length only
const VIBRATIONS: Record<string, number> = { medium: 35, strong: 70 };
const VIBRATION_DEFAULT = 15;

const listeners = new Set<NoneToVoidFunction>();
let current: InAppBanner | undefined;

export function getInAppBanner() {
  return current;
}

export function subscribeToInAppBanner(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function showInAppBanner(banner: InAppBanner) {
  setBanner(banner);
  if (IS_ANDROID && getIsFeatureOn('bannersVibration')) {
    navigator.vibrate?.(VIBRATIONS[getFeatureText('bannersVibrationPower')] || VIBRATION_DEFAULT);
  }
}

export function hideInAppBanner(key?: string) {
  if (!key || current?.key === key) setBanner(undefined);
}

export function getBannerAction() {
  return getFeatureText('bannersAction') as BannerAction;
}

export function getIsBannerNeeded(global: GlobalState, chat: ApiChat, message: Partial<ApiMessage>, {
  isMuted, isReaction, threadId,
}: { isMuted: boolean; isReaction?: boolean; threadId?: ThreadId }) {
  if (!getIsFeatureOn('inAppBanners') || !message.id || global.passcode.isScreenLocked) return false;
  if (!isReaction && getServerTime() - (message.date || 0) > MAX_AGE) return false;

  const opened = getIsListShown(global) ? undefined : selectCurrentMessageList(global);
  if (opened?.chatId === chat.id && (!chat.isForum || opened.threadId === threadId)) return false;

  if (!getIsKindOn(global, chat)) return false;
  if (getIsFeatureOn('bannersAll')) return true;
  return (getIsFeatureOn('bannersUnmuted') && !isMuted)
    || (getIsFeatureOn('bannersMentions') && Boolean(message.hasUnreadMention || message.isMentioned))
    || (getIsFeatureOn('bannersAllPrivate') && isUserId(chat.id))
    || (getIsFeatureOn('bannersArchive') && isChatArchived(chat));
}

// On a phone the list of chats covers the last chat
function getIsListShown(global: GlobalState) {
  return window.innerWidth <= MOBILE_SCREEN_MAX_WIDTH && Boolean(selectTabState(global).isLeftColumnShown);
}

function getIsKindOn(global: GlobalState, chat: ApiChat) {
  if (isChatChannel(chat)) return getIsFeatureOn('bannersChannels');
  if (isChatGroup(chat)) return getIsFeatureOn('bannersGroups');
  const user = selectUser(global, chat.id);
  return getIsFeatureOn(user && isUserBot(user) ? 'bannersBots' : 'bannersUsers');
}

function setBanner(banner: InAppBanner | undefined) {
  current = banner;
  listeners.forEach((listener) => listener());
}
