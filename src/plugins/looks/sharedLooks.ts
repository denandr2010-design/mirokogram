import { getGlobal } from '../../global';

import type { ApiLookMessage, ApiLookPart } from '../../api/gramjs/methods/looks';
import { ApiMediaFormat } from '../../api/types';

import { selectUser } from '../../global/selectors';
import { MAIN_IDB_STORE } from '../../util/browser/idb';
import { fetchBlob } from '../../util/files';
import * as mediaLoader from '../../util/mediaLoader';
import { callApi } from '../../api/gramjs';
import { getFeatureText, getIsFeatureOn, subscribeToFeatures } from '../features';
import { buildPoster, getOwnLook, getOwnMediaBlob, type OwnMediaKind } from '../profileLook';
import { buildLookRules, type Look, type LookMedia, OWN_PICTURE, parseLook } from './look';

export type BadgeType = 'user' | 'owner';

type SharedMedia = { documentId: string; mimeType: string; isOverlay?: boolean };
type SharedLook = { look: Look; banner?: SharedMedia; frame?: SharedMedia };

const STORE_USERNAME = 'mirokogram_looks';
// Only these accounts are offered to create the group: whoever creates it gets the badge of the owner
const OWNER_USERNAMES = new Set(['ksoneq', 'kskiil']);
const TAG = '#mglook';
const LOOK_PREFIX = `${TAG} look `;
const MEDIA_PREFIXES: Record<OwnMediaKind, string> = { banner: `${TAG} banner`, frame: `${TAG} frame` };
const OVERLAY_MARK = ' over';
const CACHE_KEY = 'mirokogram-looks';
const REFRESH_INTERVAL = 10 * 60 * 1000;
const START_DELAY = 5000;
const MB = 1024 * 1024;
const MAX_MEDIA_SIZE = 10 * MB;
const MEDIA_TYPES = /^(?:image\/(?:jpeg|png|gif|webp|apng)|video\/(?:mp4|webm|quicktime))$/;

let looks = new Map<string, SharedLook>();
let ownerId: string | undefined;
let isStoreMissing = false;
let isFetched = false;
let styleElement: HTMLStyleElement | undefined;
let refreshedAt = 0;
let isStarted = false;
let applyTimer: number | undefined;

const shownIds = new Set<string>();
const media = new Map<string, Partial<Record<OwnMediaKind, LookMedia>>>();
const requestedMedia = new Set<string>();
const listeners = new Set<NoneToVoidFunction>();

export function initSharedLooks() {
  if (isStarted) return;
  isStarted = true;
  subscribeToFeatures(scheduleApply);
  void MAIN_IDB_STORE.get<{ looks: [string, SharedLook][]; ownerId?: string }>(CACHE_KEY).then((cached) => {
    if (!cached || isFetched) return;
    looks = new Map(cached.looks);
    ownerId = cached.ownerId;
    update();
  }).catch(() => undefined);

  window.setTimeout(refreshIfNeeded, START_DELAY);
  document.addEventListener('visibilitychange', refreshIfNeeded);
  window.setInterval(refreshIfNeeded, REFRESH_INTERVAL);
}

export function subscribeToLooks(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getBadge(userId: string): BadgeType | undefined {
  if (!getIsFeatureOn('mgBadges')) return undefined;
  if (userId === ownerId) return 'owner';
  return looks.has(userId) || userId === getGlobal().currentUserId ? 'user' : undefined;
}

export function getSharedVideoUrl(userId: string, kind: OwnMediaKind) {
  const current = media.get(userId)?.[kind];
  return current?.isVideo && getIsFeatureOn('othersLooks') && !getIsFeatureOn('profileStill') ? current.url : undefined;
}

// Pictures of a look are downloaded once its owner has been on the screen
export function noteShownUser(userId: string) {
  if (shownIds.has(userId)) return;
  shownIds.add(userId);
  if (looks.has(userId)) void loadMedia(userId);
}

export function getShareState() {
  const { currentUserId } = getGlobal();
  const usernames = currentUserId ? selectUser(getGlobal(), currentUserId)?.usernames : undefined;
  return {
    isPublished: Boolean(currentUserId && looks.has(currentUserId)),
    canCreateStore: isStoreMissing && Boolean(usernames?.some(({ username }) => (
      OWNER_USERNAMES.has(username.toLowerCase())))),
    isStoreMissing,
  };
}

export async function shareOwnLook() {
  const look = getOwnLook();
  const parts: ApiLookPart[] = [];
  const kinds: [OwnMediaKind, string][] = [['banner', 'profileBanner'], ['frame', 'avatarRing']];
  for (const [kind, featureKey] of kinds) {
    if (getFeatureText(featureKey) !== OWN_PICTURE) continue;
    const own = await getOwnMediaBlob(kind);
    if (!own) continue;
    if (own.data.size > MAX_MEDIA_SIZE) {
      throw new Error(`${kind === 'banner' ? 'Баннер' : 'Рамка'} больше 10 МБ: для других выбери файл поменьше`);
    }
    const type = own.data.type || 'image/jpeg';
    parts.push({
      text: `${MEDIA_PREFIXES[kind]}${own.isOverlay ? OVERLAY_MARK : ''}`,
      file: new File([own.data], `${kind}.${type.split('/')[1]}`, { type }),
    });
  }
  parts.push({ text: `${LOOK_PREFIX}${JSON.stringify(look)}` });
  await publish(parts);
}

export async function unshareOwnLook() {
  await publish([]);
}

export async function createStore() {
  const { currentUserId } = getGlobal();
  const isCreated = await callApi('createLooksStore', {
    username: STORE_USERNAME,
    title: 'Mirokogram Looks',
    about: `Здесь хранится оформление профилей Mirokogram. Не пиши сюда вручную. ${currentUserId || ''}`.trim(),
  });
  if (!isCreated) throw new Error(`Имя @${STORE_USERNAME} уже занято. Напиши мне об этом в чат, где мы делаем мод`);
  await refresh();
}

async function publish(parts: ApiLookPart[]) {
  const isDone = await callApi('publishLook', {
    username: STORE_USERNAME, tag: TAG, parts, clearedPrefixes: [LOOK_PREFIX, ...Object.values(MEDIA_PREFIXES)],
  });
  if (!isDone) throw new Error('Общая группа оформлений ещё не создана');
  await refresh();
}

function refreshIfNeeded() {
  if (document.hidden || Date.now() - refreshedAt < REFRESH_INTERVAL) return;
  void refresh().catch(() => undefined);
}

async function refresh() {
  refreshedAt = Date.now();
  const result = await callApi('fetchLooks', { username: STORE_USERNAME, tag: TAG });
  isStoreMissing = !result;
  if (result) {
    isFetched = true;
    looks = collectLooks(result.messages);
    ownerId = result.ownerId || ownerId;
    void MAIN_IDB_STORE.set(CACHE_KEY, { looks: [...looks], ownerId }).catch(() => undefined);
    shownIds.forEach((userId) => {
      if (looks.has(userId)) void loadMedia(userId);
    });
  }
  update();
}

// The newest message of each kind counts
function collectLooks(messages: ApiLookMessage[]) {
  const found = new Map<string, Partial<SharedLook>>();
  messages.slice().sort((a, b) => b.id - a.id).forEach(({ userId, text, documentId, mimeType, size }) => {
    const current = found.get(userId) || {};
    found.set(userId, current);
    if (text.startsWith(LOOK_PREFIX)) {
      current.look ||= parseLook(text.slice(LOOK_PREFIX.length));
      return;
    }
    const kind = (['banner', 'frame'] as const).find((key) => text.startsWith(MEDIA_PREFIXES[key]));
    if (!kind || current[kind] || !documentId || !mimeType) return;
    if (!MEDIA_TYPES.test(mimeType) || !size || size > MAX_MEDIA_SIZE) return;
    current[kind] = { documentId, mimeType, isOverlay: text.endsWith(OVERLAY_MARK) };
  });
  return new Map([...found].filter((entry): entry is [string, SharedLook] => Boolean(entry[1].look)));
}

async function loadMedia(userId: string) {
  if (!isFetched || userId === getGlobal().currentUserId) return;
  const shared = looks.get(userId)!;
  await Promise.all((['banner', 'frame'] as const).map(async (kind) => {
    const source = shared[kind];
    const isUsed = (kind === 'banner' ? shared.look.banner : shared.look.ring) === OWN_PICTURE;
    if (!source || !isUsed || requestedMedia.has(source.documentId)) return;
    requestedMedia.add(source.documentId);
    try {
      const loadedUrl = await mediaLoader.fetch(`document${source.documentId}`, ApiMediaFormat.BlobUrl);
      if (!loadedUrl) throw new Error();
      const isVideo = source.mimeType.startsWith('video/');
      const blob = new Blob([await fetchBlob(loadedUrl)], { type: source.mimeType });
      const poster = isVideo ? await buildPoster(blob).catch(() => undefined) : undefined;
      media.set(userId, {
        ...media.get(userId),
        [kind]: {
          url: URL.createObjectURL(blob),
          posterUrl: poster && URL.createObjectURL(poster),
          isVideo,
          isOverlay: source.isOverlay,
        },
      });
      update();
    } catch {
      requestedMedia.delete(source.documentId);
    }
  }));
}

function update() {
  scheduleApply();
  listeners.forEach((listener) => listener());
}

// Every change of the styles makes the browser look over the whole page again, so changes are put together
function scheduleApply() {
  window.clearTimeout(applyTimer);
  applyTimer = window.setTimeout(apply, 100);
}

function apply() {
  if (!styleElement) {
    styleElement = document.createElement('style');
    document.head.appendChild(styleElement);
  }
  const { currentUserId } = getGlobal();
  const isStill = getIsFeatureOn('profileStill');
  const css = !getIsFeatureOn('othersLooks') ? '' : [...looks]
    .filter(([userId]) => userId !== currentUserId && /^\d+$/.test(userId))
    .map(([userId, { look }]) => buildLookRules(look, media.get(userId) || {}, {
      avatar: `.mg-a${userId}`,
      name: `.mg-n${userId}`, profile: `.mg-p${userId}`, row: `.mg-r${userId} > .ListItem-button`,
    }, isStill)).join('\n');
  if (styleElement.textContent !== css) styleElement.textContent = css;
}
