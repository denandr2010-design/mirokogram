import { PLUGINS_IDB_STORE } from '../util/browser/idb';

// The code of a plugin may take megabytes, and `localStorage` has room for only a few of them in total

const savedCodes = new Map<string, string>();

export function getIsCodeSaved(id: string, code: string) {
  return savedCodes.get(id) === code;
}

export async function saveCodes(codes: [string, string][]) {
  await PLUGINS_IDB_STORE.setMany(codes);
  codes.forEach(([id, code]) => savedCodes.set(id, code));
}

export async function readCodes(ids: string[]) {
  const codes = await PLUGINS_IDB_STORE.getMany<string>(ids);
  ids.forEach((id, index) => {
    if (codes[index]) savedCodes.set(id, codes[index]);
  });
  return savedCodes;
}

export function removeCode(id: string) {
  savedCodes.delete(id);
  void PLUGINS_IDB_STORE.del(id).catch(() => undefined);
}

export type PluginFiles = Record<string, string>;

const FILES_KEY = '#files';

/** Files that Python plugins write, by path, in base64 */
export function readPluginFiles() {
  return PLUGINS_IDB_STORE.get<PluginFiles>(FILES_KEY).catch(() => undefined);
}

export async function savePluginFiles(files: PluginFiles) {
  await PLUGINS_IDB_STORE.set(FILES_KEY, files);
  return true;
}
