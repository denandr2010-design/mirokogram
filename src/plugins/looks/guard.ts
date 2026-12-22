import type { ApiLookMessage, ApiStoreMessage } from '../../api/gramjs/methods/looks';

// Protection from those who flood the common group. Everybody's client skips the flooders by itself, and the client of
// the owner also cleans the group.

// An honest client keeps a message for the look and for each of its files, and twice as many while it replaces them
export const MAX_USER_MESSAGES = 30;
const FLOOD_MESSAGES = 90;
const FLOOD_PERIOD = 60 * 60;
const SHARE_PAUSE = 5 * 60 * 1000;
const MAX_SHARES_PER_DAY = 10;
const DAY = 24 * 60 * 60 * 1000;
const SHARES_KEY = 'mirokogram-look-shares';
const HIDDEN_KEY = 'mirokogram-hidden-looks';

let hiddenIds: Set<string> | undefined;

export function dropFlooders(messages: ApiLookMessage[]) {
  const counts = new Map<string, number>();
  messages.forEach(({ userId }) => counts.set(userId, (counts.get(userId) || 0) + 1));
  return messages.filter(({ userId }) => counts.get(userId)! <= MAX_USER_MESSAGES);
}

// Only what the group isn't meant for: chatter, records of joining, and looks that a newer one has replaced
export function findJunk(history: ApiStoreMessage[], getKind: (text: string) => string | undefined, ownerId: string) {
  const seenKinds = new Set<string>();
  return history.slice().sort((a, b) => b.id - a.id).filter(({ userId, text, isService }) => {
    if (isService) return true;
    // Without a sender it is written by the group itself, which only its owner can do
    if (!userId || userId === ownerId) return false;
    const kind = getKind(text);
    if (!kind) return true;
    const key = `${userId} ${kind}`;
    if (seenKinds.has(key)) return true;
    seenKinds.add(key);
    return false;
  }).map(({ id }) => id);
}

export function findFlooders(history: ApiStoreMessage[], ownerId: string) {
  const since = Date.now() / 1000 - FLOOD_PERIOD;
  const counts = new Map<string, number>();
  history.forEach(({ userId, date, isService }) => {
    if (!userId || userId === ownerId || isService || date < since) return;
    counts.set(userId, (counts.get(userId) || 0) + 1);
  });
  return [...counts].filter(([, count]) => count >= FLOOD_MESSAGES).map(([userId]) => userId);
}

export function checkCanShare() {
  const shares = readShares();
  const wait = shares.length ? Math.max(...shares) + SHARE_PAUSE - Date.now() : 0;
  if (wait > 0) throw new Error(`Обновлять можно раз в 5 минут. Подожди ещё ${Math.ceil(wait / 60000)} мин.`);
  if (shares.length >= MAX_SHARES_PER_DAY) {
    throw new Error(`Обновлять можно ${MAX_SHARES_PER_DAY} раз в сутки. Попробуй завтра.`);
  }
}

export function noteShare() {
  writeList(SHARES_KEY, [...readShares(), Date.now()]);
}

export function getIsLookHidden(userId: string) {
  hiddenIds ||= new Set(readList(HIDDEN_KEY).map(String));
  return hiddenIds.has(userId);
}

export function toggleLookHidden(userId: string) {
  if (getIsLookHidden(userId)) hiddenIds!.delete(userId);
  else hiddenIds!.add(userId);
  writeList(HIDDEN_KEY, [...hiddenIds!]);
}

function readShares() {
  return readList(SHARES_KEY).map(Number).filter((time) => time > Date.now() - DAY && time <= Date.now());
}

function readList(key: string): unknown[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeList(key: string, list: unknown[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Then it holds until the app is closed
  }
}
