import {
  clear,
  createStore,
  del,
  delMany,
  entries as getEntries,
  get,
  getMany,
  keys as getKeys,
  set,
  setMany,
  update,
  values as getValues,
} from 'idb-keyval';

type Store = ReturnType<typeof createStore>;

// iOS drops connections without a word, usually while the application is in the background. Until the page is reloaded
// everything would fail then
const LOST_CONNECTION_ERRORS = new Set(['InvalidStateError', 'UnknownError', 'AbortError']);

function createLastingStore(name: string): Store {
  let store = createStore(name, 'store');
  return async (mode, callback) => {
    const current = store;
    try {
      return await current(mode, callback);
    } catch (err) {
      if (!LOST_CONNECTION_ERRORS.has((err as Error | undefined)?.name || '')) throw err;
      if (store === current) store = createStore(name, 'store');
      return store(mode, callback);
    }
  };
}

class IdbStore {
  public store: Store;

  constructor(name: string) {
    this.store = createLastingStore(name);
  }

  public set(key: string, value: any) {
    return set(key, value, this.store);
  }

  public setMany(entries: [string, any][]) {
    return setMany(entries, this.store);
  }

  public get<T = unknown>(key: string) {
    return get<T>(key, this.store);
  }

  public getMany<T = unknown>(keys: string[]) {
    return getMany<T>(keys, this.store);
  }

  public clear() {
    return clear(this.store);
  }

  public del(key: string) {
    return del(key, this.store);
  }

  public delMany(keys: string[]) {
    return delMany(keys, this.store);
  }

  public entries() {
    return getEntries(this.store);
  }

  public keys() {
    return getKeys(this.store);
  }

  public values<T = unknown>() {
    return getValues<T>(this.store);
  }

  public update<T = unknown>(key: string, updater: (oldValue: T | undefined) => T) {
    return update(key, updater, this.store);
  }
}

export const MAIN_IDB_STORE = new IdbStore('tt-data');
export const PASSCODE_IDB_STORE = new IdbStore('tt-passcode');
export const PUSH_IDB_STORE = new IdbStore('tt-push');
export const TON_CONNECT_IDB_STORE = new IdbStore('tt-tonconnect');
export const WALLET_IDB_STORE = new IdbStore('tt-wallet');
export const PLUGINS_IDB_STORE = new IdbStore('mirokogram-plugins');
export const CHATS_IDB_STORE = new IdbStore('mirokogram-chats');
export const STORY_DRAFTS_IDB_STORE = new IdbStore('tt-story-drafts');
