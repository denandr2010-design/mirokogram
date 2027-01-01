import { getActions, getGlobal } from '../global';

// What plugins tell others about the user. It outlives the page, or the app would be online until plugins have started

export type PluginPresence = {
  status?: 'online' | 'offline';
  noRead?: boolean;
  noTyping?: boolean;
  noStoryViews?: boolean;
};

const STORAGE_KEY = 'mirokogram-plugin-presence';
// Telegram brings a user online by itself after a sent message, and forgets about it when nothing repeats it
const REPEAT_INTERVAL = 30 * 1000;

let presences: Record<string, PluginPresence> = readPresences();
let repeatTimer: number | undefined;

updateTimer();

function readPresences() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Record<string, PluginPresence>;
  } catch {
    return {};
  }
}

export function getForcedStatus() {
  const statuses = Object.values(presences).map(({ status }) => status);
  return statuses.find((status) => status === 'offline') || statuses.find(Boolean);
}

export function getIsPresenceHidden(key: 'noRead' | 'noTyping' | 'noStoryViews') {
  return Object.values(presences).some((presence) => presence[key]);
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
  const previousStatus = getForcedStatus();
  presences = newPresences;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presences));
  } catch {
    // The plugin sets it again on the next start
  }
  updateTimer();
  if (getForcedStatus() !== previousStatus) sendStatus();
}

function updateTimer() {
  window.clearInterval(repeatTimer);
  repeatTimer = getForcedStatus() ? window.setInterval(sendStatus, REPEAT_INTERVAL) : undefined;
}

function sendStatus() {
  if (getGlobal().currentUserId) getActions().updateIsOnline({ isOnline: !document.hidden });
}
