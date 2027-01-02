import type { ThreadId, ThreadReadState } from '../types';

import { getIsFeatureOn } from './features';

// Messages seen in the ghost mode are read only here. The server goes on counting them, so its counters are corrected
// every time they come

type LocalRead = {
  maxId: number;
  // What the server has as read, and how many messages after it are read here
  serverReadId: number;
  readCount: number;
};

const STORAGE_KEY = 'mirokogram-local-reads';
const MAX_THREADS = 1000;

let loadedUserId: string | undefined;
let reads: Record<string, LocalRead> = {};

// Another tab could have changed them
window.addEventListener('storage', ({ key }) => {
  if (key?.startsWith(STORAGE_KEY)) loadedUserId = undefined;
});

export function getIsReadLocally() {
  return getIsFeatureOn('ghostReadLocal');
}

export function saveLocalRead(
  userId: string, chatId: string, threadId: ThreadId, maxId: number, readCount: number, readState?: ThreadReadState,
) {
  const key = buildKey(chatId, threadId);
  const serverReadId = readState?.lastReadInboxMessageId || 0;
  const { [key]: previous, ...rest } = getReads(userId);
  const isContinued = previous?.maxId === serverReadId;
  // The latest ones are at the end, and the oldest get dropped
  const entries = Object.entries({
    ...rest,
    [key]: {
      maxId,
      serverReadId: isContinued ? previous.serverReadId : serverReadId,
      readCount: readCount + (isContinued ? previous.readCount : 0),
    },
  }).slice(-MAX_THREADS);
  reads = Object.fromEntries(entries);

  try {
    localStorage.setItem(buildStorageKey(userId), JSON.stringify(reads));
  } catch {
    // They stay read until the page is closed
  }
}

export function applyLocalRead(
  userId: string | undefined, chatId: string, threadId: ThreadId, update: Partial<ThreadReadState>,
): Partial<ThreadReadState> {
  const { lastReadInboxMessageId, unreadCount } = update;
  if (!userId || lastReadInboxMessageId === undefined || unreadCount === undefined || !getIsReadLocally()) return update;

  const read = getReads(userId)[buildKey(chatId, threadId)];
  // Once the user has read something on another device, it isn't known how many of the messages are still counted
  if (!read || lastReadInboxMessageId !== read.serverReadId) return update;

  return {
    ...update,
    lastReadInboxMessageId: read.maxId,
    unreadCount: Math.max(0, unreadCount - read.readCount),
  };
}

export function forgetLocalReads(userId: string) {
  loadedUserId = undefined;
  localStorage.removeItem(buildStorageKey(userId));
}

function getReads(userId: string) {
  if (loadedUserId !== userId) {
    loadedUserId = userId;
    try {
      reads = JSON.parse(localStorage.getItem(buildStorageKey(userId)) || '{}') as Record<string, LocalRead>;
    } catch {
      reads = {};
    }
  }
  return reads;
}

function buildStorageKey(userId: string) {
  return `${STORAGE_KEY}:${userId}`;
}

function buildKey(chatId: string, threadId: ThreadId) {
  return `${chatId}_${threadId}`;
}
