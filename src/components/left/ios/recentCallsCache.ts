import { getGlobal } from '../../../global';

import type { PluginTlObject } from '../../../api/types';

import { invokeRawRequest } from '../../../plugins/pluginHost';

export type RecentCall = {
  id: number;
  userId: string;
  date: number;
  isOutgoing: boolean;
  isMissed: boolean;
  isVideo: boolean;
  duration: number;
};

const CALLS_LIMIT = 60;

let cached: { ownerId?: string; calls: RecentCall[] } | undefined;

export function getCachedCalls() {
  return cached && cached.ownerId === getGlobal().currentUserId ? cached.calls : undefined;
}

export async function fetchRecentCalls(): Promise<RecentCall[]> {
  const ownerId = getGlobal().currentUserId;
  const response = await invokeRawRequest({
    _: 'TL_messages_search',
    peer: { _: 'TL_inputPeerEmpty' },
    q: '',
    filter: { _: 'TL_inputMessagesFilterPhoneCalls' },
    limit: CALLS_LIMIT,
  });

  const calls = (response.messages as PluginTlObject[]).flatMap((message) => {
    const action = message.action as PluginTlObject | undefined;
    const { user_id: userId } = message.peer_id as { user_id?: number };
    if (action?._ !== 'TL_messageActionPhoneCall' || !userId) return [];
    const reason = (action.reason as PluginTlObject | undefined)?._;
    return [{
      id: message.id as number,
      userId: String(userId),
      date: message.date as number,
      isOutgoing: Boolean(message.out),
      isMissed: reason === 'TL_phoneCallDiscardReasonMissed' || (!action.duration && !message.out),
      isVideo: Boolean(action.video),
      duration: Number(action.duration || 0),
    }];
  });
  cached = { ownerId, calls };
  return calls;
}
