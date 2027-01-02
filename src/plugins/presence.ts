import { getActions, getGlobal } from '../global';

import { getIsFeatureOn, subscribeToFeatures } from './features';
import { getIsHiddenByException } from './ghostExceptions';

// What the ghost mode and plugins tell others about the user. The wishes of plugins outlive the page, or the app would
// be online until they have started

export type PluginPresence = {
  status?: 'online' | 'offline';
  noRead?: boolean;
  noTyping?: boolean;
  noStoryViews?: boolean;
};

const STORAGE_KEY = 'mirokogram-plugin-presence';
const GHOST_FEATURES = { noRead: 'ghostRead', noTyping: 'ghostTyping', noStoryViews: 'ghostStories' };
// Telegram brings a user online by itself after a sent message, and forgets about it when nothing repeats it
const REPEAT_INTERVAL = 30 * 1000;

let presences: Record<string, PluginPresence> = readPresences();
let repeatTimer: number | undefined;
let appliedStatus: PluginPresence['status'];

function readPresences() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Record<string, PluginPresence>;
  } catch {
    return {};
  }
}

export function initPresence() {
  updateStatus();
  subscribeToFeatures(updateStatus);
}

function getIsGhost(feature: string) {
  return getIsFeatureOn('ghost') && getIsFeatureOn(feature);
}

export function getForcedStatus(): PluginPresence['status'] {
  if (getIsGhost('ghostOffline')) return 'offline';
  const statuses = Object.values(presences).map(({ status }) => status);
  return statuses.find((status) => status === 'offline') || statuses.find(Boolean);
}

export function getIsPresenceHidden(key: 'noRead' | 'noTyping' | 'noStoryViews', chatId?: string) {
  const isHiddenByException = chatId && key !== 'noStoryViews'
    ? getIsHiddenByException(chatId, key === 'noRead' ? 'read' : 'typing') : undefined;
  if (typeof isHiddenByException === 'boolean') return isHiddenByException;
  return getIsGhost(GHOST_FEATURES[key]) || Object.values(presences).some((presence) => presence[key]);
}

export function setPluginPresence(pluginId: string, raw: AnyLiteral) {
  if (raw.status !== undefined && raw.status !== 'online' && raw.status !== 'offline') {
    throw new Error('status: online, offline или ничего');
  }
  applyPresences({
    ...presences,
    [pluginId]: {
      status: raw.status,
      noRead: raw.noRead === true,
      noTyping: raw.noTyping === true,
      noStoryViews: raw.noStoryViews === true,
    },
  });
}

export function removePluginPresence(pluginId: string) {
  if (!presences[pluginId]) return;
  const { [pluginId]: removed, ...rest } = presences;
  applyPresences(rest);
}

function applyPresences(newPresences: Record<string, PluginPresence>) {
  presences = newPresences;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presences));
  } catch {
    // The plugin sets it again on the next start
  }
  updateStatus();
}

function updateStatus() {
  const status = getForcedStatus();
  if (status === appliedStatus) return;
  appliedStatus = status;
  window.clearInterval(repeatTimer);
  repeatTimer = status ? window.setInterval(sendStatus, REPEAT_INTERVAL) : undefined;
  sendStatus();
}

/** Telegram brings the user online after a message, a reaction and the like */
export function leaveOnline() {
  if (getForcedStatus() === 'offline') sendStatus();
}

function sendStatus() {
  if (getGlobal().currentUserId) getActions().updateIsOnline({ isOnline: !document.hidden });
}
