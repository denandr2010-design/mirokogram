import type { ApiDocument } from '../api/types';
import { ApiMediaFormat } from '../api/types';

import { getDocumentMediaHash } from '../global/helpers';
import { callApi } from '../api/gramjs';
import { parsePlugin, type PluginInfo } from './pluginHost';

// A plugin file tapped in a chat isn't saved as other files are: the user is asked whether to install it

export type PluginOffer = {
  plugin: PluginInfo;
  onSaveFile: NoneToVoidFunction;
};

const PLUGIN_EXTENSION_REGEX = /\.(?:plugin|py|js)$/i;
const MAX_PLUGIN_SIZE = 10 * 1024 * 1024;

const listeners = new Set<NoneToVoidFunction>();
let offer: PluginOffer | undefined;

export function getPluginOffer() {
  return offer;
}

export function subscribeToPluginOffer(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setOffer(newOffer: PluginOffer | undefined) {
  offer = newOffer;
  listeners.forEach((listener) => listener());
}

export function closePluginOffer() {
  setOffer(undefined);
}

export function getCanBePlugin({ fileName, size }: ApiDocument) {
  return PLUGIN_EXTENSION_REGEX.test(fileName) && size <= MAX_PLUGIN_SIZE;
}

/** Resolves to `false` when the file turns out not to be a plugin */
export async function offerPluginFromFile(document: ApiDocument, onSaveFile: NoneToVoidFunction) {
  const url = getDocumentMediaHash(document, 'download');
  const result = url && await callApi('downloadMedia', { url, mediaFormat: ApiMediaFormat.BlobUrl });
  const dataBlob = result && result.dataBlob;
  if (!dataBlob) return false;

  const code = await (typeof dataBlob === 'string' ? await fetch(dataBlob) : dataBlob).text();
  let plugin: PluginInfo;
  try {
    plugin = parsePlugin(code);
  } catch {
    return false;
  }
  setOffer({ plugin, onSaveFile });
  return true;
}

export function compareVersions(first = '', second = '') {
  const [a, b] = [first, second].map((version) => (version.match(/\d+/g) || []).map(Number));
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] || 0) - (b[i] || 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}
