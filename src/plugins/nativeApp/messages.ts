import type { ApiPhoneCall } from '../../api/types';

import { callNative } from './bridge';
import { readPicture } from './polyfills';

type NativeMessage = {
  chatId: string;
  threadId?: string;
  messageId: number;
  kind: 'private' | 'group' | 'channel';
  title: string;
  sender?: string;
  senderId?: string;
  text: string;
  /** In milliseconds */
  time: number;
  isSilent?: boolean;
  isReaction?: boolean;
  /** The passcode is on: neither the text nor the chat may be shown */
  isHidden?: boolean;
  canReply?: boolean;
};

const AVATAR_SIZE = 160;

export async function showNativeMessage(message: NativeMessage, avatarUrl?: string, senderAvatarUrl?: string) {
  const [icon, senderIcon] = await Promise.all([avatarUrl, senderAvatarUrl].map(readAvatar));
  callNative('message', { ...message, icon, senderIcon });
}

export function closeNativeMessages(chatId: string, maxId?: number) {
  callNative('closeMessages', { chatId, maxId });
}

export async function showNativeCall(call: ApiPhoneCall, name: string, avatarUrl?: string) {
  callNative('call', { name, isVideo: call.isVideo, icon: await readAvatar(avatarUrl) });
}

function readAvatar(url?: string) {
  return url ? readPicture(url, AVATAR_SIZE).catch(() => undefined) : undefined;
}
