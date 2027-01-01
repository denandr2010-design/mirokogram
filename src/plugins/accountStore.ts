import { getGlobal } from '../global';

import { MAIN_IDB_STORE } from '../util/browser/idb';
import { getAccountsInfo } from '../util/multiaccount';

// The storage of the browser is common to all accounts, so what belongs to one of them has its id in the key

function buildKey(key: string, userId: string) {
  return `${key}:${userId}`;
}

export async function readAccountData<T>(key: string): Promise<T | undefined> {
  const userId = getGlobal().currentUserId;
  if (!userId) return undefined;
  const ownKey = buildKey(key, userId);
  const own = await MAIN_IDB_STORE.get<T>(ownKey);
  // Lists without an owner can be given to an account only when it is the only one
  if (own !== undefined || Object.keys(getAccountsInfo()).length > 1) return own;

  const common = await MAIN_IDB_STORE.get<T>(key);
  // Another tab may have moved it in the meantime
  if (common === undefined) return MAIN_IDB_STORE.get<T>(ownKey);
  await MAIN_IDB_STORE.set(ownKey, common);
  await MAIN_IDB_STORE.del(key);
  return common;
}

export async function writeAccountData(key: string, value: unknown) {
  const userId = getGlobal().currentUserId;
  if (userId) await MAIN_IDB_STORE.set(buildKey(key, userId), value);
}

export async function updateAccountData<T>(key: string, update: (previous?: T) => T) {
  // Moves the list without an owner first
  await readAccountData(key);
  const userId = getGlobal().currentUserId;
  if (userId) await MAIN_IDB_STORE.update<T>(buildKey(key, userId), update);
}

/** The list without an owner goes too, as it may hold something of this account */
export function removeAccountData(key: string, userId: string) {
  return Promise.all([MAIN_IDB_STORE.del(buildKey(key, userId)), MAIN_IDB_STORE.del(key)]);
}
