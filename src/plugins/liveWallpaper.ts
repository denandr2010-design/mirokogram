import { MAIN_IDB_STORE } from '../util/browser/idb';
import { getIsFeatureOn, setFeature, subscribeToFeatures } from './features';
import { buildPoster, MAX_VIDEO_SIZE } from './profileLook';

// A video of the user behind every chat

type StoredWallpaper = {
  data: Blob;
  // Seen until the video starts: iOS doesn't start one by itself while it saves battery
  poster?: Blob;
};
export type LiveWallpaper = { url: string; posterUrl?: string };

const STORE_KEY = 'mirokogram-live-wallpaper';

const listeners = new Set<NoneToVoidFunction>();
let shown: LiveWallpaper | undefined;
let loadPromise: Promise<void> | undefined;

export function loadLiveWallpaper() {
  loadPromise ||= MAIN_IDB_STORE.get<StoredWallpaper>(STORE_KEY).then((stored) => {
    if (stored && !shown) show(stored);
  }).catch(() => undefined);
}

export function getHasLiveWallpaper() {
  return Boolean(shown);
}

export function getLiveWallpaper() {
  return getIsFeatureOn('liveWallpaper') ? shown : undefined;
}

export function subscribeToLiveWallpaper(listener: NoneToVoidFunction) {
  const unsubscribe = subscribeToFeatures(listener);
  listeners.add(listener);
  return () => {
    unsubscribe();
    listeners.delete(listener);
  };
}

export async function setLiveWallpaper(file: File) {
  if (!file.type.startsWith('video/')) throw new Error('Для живых обоев нужно видео');
  if (file.size > MAX_VIDEO_SIZE) throw new Error('Видео больше 60 МБ. Обрежь его и попробуй ещё раз.');
  const stored: StoredWallpaper = {
    data: new Blob([file], { type: file.type }), poster: await buildPoster(file),
  };
  await MAIN_IDB_STORE.set(STORE_KEY, stored);
  show(stored);
  setFeature('liveWallpaper', true);
  // Hides every wallpaper, the live one too
  if (getIsFeatureOn('plainWallpaper')) setFeature('plainWallpaper', false);
}

export async function removeLiveWallpaper() {
  await MAIN_IDB_STORE.del(STORE_KEY);
  show(undefined);
}

function show(stored: StoredWallpaper | undefined) {
  if (shown) {
    URL.revokeObjectURL(shown.url);
    if (shown.posterUrl) URL.revokeObjectURL(shown.posterUrl);
  }
  shown = stored && {
    url: URL.createObjectURL(stored.data), posterUrl: stored.poster && URL.createObjectURL(stored.poster),
  };
  listeners.forEach((listener) => listener());
}
