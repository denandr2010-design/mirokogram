import { getGlobal } from '../global';

import type { ThreadId } from '../types';
import { MAIN_THREAD_ID } from '../api/types';

import { selectChat, selectChatLastMessageId } from '../global/selectors';
import { selectThreadInfo } from '../global/selectors/threads';
import { callApi } from '../api/gramjs';
import { getIsFeatureOn } from './features';
import { getIsPresenceHidden, leaveOnline } from './presence';

const LEAVE_DELAY = 1000;

/** After an answer, a reaction or a vote: the other side knows anyway that the user has seen the chat */
export function noteOwnAction(chatId: string, threadId: ThreadId = MAIN_THREAD_ID) {
  // Telegram shows the user online after any of these
  window.setTimeout(leaveOnline, LEAVE_DELAY);
  if (!getIsFeatureOn('ghostReadOnAction') || !getIsPresenceHidden('noRead', chatId)) return;

  const global = getGlobal();
  const chat = selectChat(global, chatId);
  const maxId = threadId === MAIN_THREAD_ID
    ? selectChatLastMessageId(global, chatId) : selectThreadInfo(global, chatId, threadId)?.lastMessageId;
  if (chat && maxId) void callApi('markMessageListRead', { chat, threadId, maxId });
}
