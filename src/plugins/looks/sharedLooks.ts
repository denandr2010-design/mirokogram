import { addCallback } from '../../lib/teact/teactn';
import { getGlobal } from '../../global';

import type { ApiLookMessage, ApiLookPart, ApiStoreReference } from '../../api/gramjs/methods/looks';
import type { GlobalState } from '../../global/types';
import type { Block } from './blocks';
import { ApiMediaFormat } from '../../api/types';

import { selectUser } from '../../global/selectors';
import { MAIN_IDB_STORE } from '../../util/browser/idb';
import { fetchBlob } from '../../util/files';
import * as mediaLoader from '../../util/mediaLoader';
import { callApi } from '../../api/gramjs';
import { getIsFeatureOn, subscribeToFeatures } from '../features';
import {
  buildPoster, DECOR_KINDS, getIsMediaUsed, getOwnLook, getOwnMediaBlob, OWN_MEDIA_KINDS, type OwnMediaKind,
  PAGE_MEDIA_KINDS,
} from '../profileLook';
import {
  checkCanShare, dropFlooders, findFlooders, findJunk, getIsLookHidden, noteShare, toggleLookHidden,
} from './guard';
import { readImageSize } from './imageSize';
import {
  type AvatarPlace, buildDecors, getAvatarLook, type Look, type LookMedia, OWN_DECOR_KEYS, parseLook, writeLook,
} from './look';
import { buildLookRules } from './lookRules';

export type BadgeType = 'user' | 'tester' | 'owner';

type SharedMedia = { documentId: string; mimeType: string; size: number; isOverlay?: boolean };
// A mark is an empty look, which only tells that its owner uses Mirokogram
type SharedLook = { look: Look; isMark?: boolean } & Partial<Record<OwnMediaKind, SharedMedia>>;

const STORE_USERNAME = 'mirokogram_looks';
// Only these accounts are offered to create the group: whoever creates it gets the badge of the owner
const OWNER_USERNAMES = new Set(['ksoneq', 'kskiil']);
const TAG = '#mglook';
const LOOK_PREFIX = `${TAG} look `;
const MEDIA_PREFIX = `${TAG} `;
const MARK_TEXT = `${LOOK_PREFIX}{}`;
// The mark at the end tells one file from another, so that what is already in the group isn't sent again
const MEDIA_TEXT = new RegExp(`^${MEDIA_PREFIX}([a-z]+\\d?)( over)?(?: =[\\da-f]{16})?$`);
const MEDIA_TITLES: Partial<Record<OwnMediaKind, string>> = {
  banner: 'Баннер', frame: 'Рамка', page: 'Фон страницы', row: 'Фон в списке чатов',
};
// Counts only when the owner of the group has sent it. It begins with a tag of its own, because sharing of a look clears
// everything that begins with the common one, which is still needed to be found together with looks
const TESTERS_PREFIX = `#mgtesters ${TAG} `;
const TESTERS_TEXT = new RegExp(`^${TESTERS_PREFIX}(\\d+(?: \\d+)*)$`);
const MAX_TESTERS = 200;
const OWN_LIST_DELAY = 60 * 1000;
const OVERLAY_MARK = ' over';
const CACHE_KEY = 'mirokogram-looks';
const REFRESH_INTERVAL = 10 * 60 * 1000;
const START_DELAY = 2000;
// Telegram may not answer at once after a start or a change of the network
const RETRY_DELAYS = [5, 15, 30, 60, 120, 300].map((seconds) => seconds * 1000);
const REQUEST_TIMEOUT = 60 * 1000;
const MAX_MEDIA_RETRIES = 4;
const MB = 1024 * 1024;
const MAX_MEDIA_SIZE = 10 * MB;
// What the pictures of others may take from the user's traffic until the app is closed
const MAX_SESSION_SIZE = 150 * MB;
const MAX_MESSAGE_LENGTH = 4000;
const MAX_IMAGE_SIDE = 4096;
const CLEANED_KEY = 'mirokogram-looks-cleaned';
const FLOOD_BAN = 24 * 60 * 60;
const MEDIA_TYPES = /^(?:image\/(?:jpeg|png|gif|webp|apng)|video\/(?:mp4|webm|quicktime))$/;

let looks = new Map<string, SharedLook>();
let ownerId: string | undefined;
let testerIds = new Set<string>();
let testersChangedAt = 0;
let testersQueue: Promise<unknown> = Promise.resolve();
let isOwner = false;
let downloadedSize = 0;
let lastMessages: ApiLookMessage[] = [];
let isStoreMissing = false;
let isFetched = false;
let styleElement: HTMLStyleElement | undefined;
let refreshedAt = 0;
let requestedAt = 0;
let retryCount = 0;
let retryTimer: number | undefined;
let mediaRetryCount = 0;
let mediaRetryTimer: number | undefined;
let isConnected = false;
let reference: ApiStoreReference & { userId: string } | undefined;
let isStarted = false;
let applyTimer: number | undefined;

const shownIds = new Set<string>();
const openedIds = new Set<string>();
const media = new Map<string, Partial<Record<OwnMediaKind, LookMedia>>>();
const requestedMedia = new Set<string>();
const listeners = new Set<NoneToVoidFunction>();

export function initSharedLooks() {
  if (isStarted) return;
  isStarted = true;
  subscribeToFeatures(() => {
    scheduleApply();
    listeners.forEach((listener) => listener());
    loadShownMedia();
  });
  void MAIN_IDB_STORE.get<{
    looks: [string, SharedLook][]; ownerId?: string; testerIds?: string[]; reference?: typeof reference;
  }>(CACHE_KEY).then((cached) => {
    if (!cached || isFetched) return;
    // What an older version has saved is read as a message would be
    looks = new Map(cached.looks.map(([userId, shared]) => (
      [userId, { ...shared, look: parseLook(JSON.stringify(shared.look))! }])));
    ownerId = cached.ownerId;
    testerIds = new Set(cached.testerIds);
    reference = cached.reference;
    update();
  }).catch(() => undefined);

  window.setTimeout(refreshIfNeeded, START_DELAY);
  document.addEventListener('visibilitychange', refreshIfNeeded);
  window.setInterval(refreshIfNeeded, REFRESH_INTERVAL);
  addCallback(watchConnection);
}

function watchConnection({ connectionState }: GlobalState) {
  const isNowConnected = connectionState === 'connectionStateReady';
  if (isNowConnected === isConnected) return;
  isConnected = isNowConnected;
  if (isConnected && retryCount) refreshIfNeeded();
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
  if (testerIds.has(userId)) return 'tester';
  return looks.has(userId) || userId === getGlobal().currentUserId ? 'user' : undefined;
}

export function getSharedDecors(userId: string, place: AvatarPlace) {
  const shared = looks.get(userId);
  if (!shared || !getIsLookShown(userId)) return undefined;
  const own = getSharedMedia(userId);
  const { decors } = getAvatarLook(shared.look, place);
  return buildDecors(decors, (key) => own[DECOR_KINDS[OWN_DECOR_KEYS.indexOf(key)]]?.url);
}

export function getSharedPage(userId: string) {
  const shared = looks.get(userId);
  return shared && getIsLookShown(userId) ? { look: shared.look, media: getSharedMedia(userId) } : undefined;
}

function getSharedMedia(userId: string) {
  return (getIsFeatureOn('othersMedia') && media.get(userId)) || {};
}

export function getSharedVideoUrl(userId: string, kind: 'banner' | 'frame') {
  const current = media.get(userId)?.[kind];
  return current?.isVideo && getIsLookShown(userId) && getIsFeatureOn('othersMedia')
    && !getIsFeatureOn('profileStill') ? current.url : undefined;
}

// Pictures of a look are downloaded once its owner has been on the screen
export function noteShownUser(userId: string) {
  if (shownIds.has(userId)) return;
  shownIds.add(userId);
  if (looks.has(userId)) void loadMedia(userId);
}

export function noteOpenedProfile(userId: string) {
  shownIds.add(userId);
  if (openedIds.has(userId)) return;
  openedIds.add(userId);
  if (looks.has(userId)) void loadMedia(userId);
}

export function getShareState() {
  const { currentUserId } = getGlobal();
  const usernames = currentUserId ? selectUser(getGlobal(), currentUserId)?.usernames : undefined;
  return {
    isPublished: Boolean(currentUserId && getHasLook(currentUserId)),
    isMarked: Boolean(currentUserId && looks.has(currentUserId)),
    canCreateStore: isStoreMissing && Boolean(usernames?.some(({ username }) => (
      OWNER_USERNAMES.has(username.toLowerCase())))),
    isStoreMissing,
    isOwner,
  };
}

export async function shareOwnLook() {
  checkCanShare();
  const look = getOwnLook();
  const parts: ApiLookPart[] = [];
  for (const kind of OWN_MEDIA_KINDS) {
    if (!getIsMediaUsed(look, kind)) continue;
    const own = await getOwnMediaBlob(kind);
    if (!own) continue;
    if (own.data.size > MAX_MEDIA_SIZE) {
      const title = MEDIA_TITLES[kind] || (kind.startsWith('block') ? 'Картинка в блоке' : 'Украшение');
      throw new Error(`${title} больше 10 МБ: для других выбери файл поменьше`);
    }
    const type = own.data.type || 'image/jpeg';
    parts.push({
      text: `${MEDIA_PREFIX}${kind}${own.isOverlay ? OVERLAY_MARK : ''} =${await buildFileMark(own.data)}`,
      canReuse: true,
      file: new File([own.data], `${kind}.${type.split('/')[1]}`, { type }),
    });
  }
  const text = `${LOOK_PREFIX}${writeLook({ ...look, blocks: look.blocks.map(cleanHiddenBlock) })}`;
  if (text.length > MAX_MESSAGE_LENGTH) throw new Error('В блоках слишком много текста. Сократи его');
  parts.push({ text });
  await publish(parts);
  noteShare();
}

/** Shows others the badge of a user who hasn't shared a look */
export async function shareMark() {
  await publish([{ text: MARK_TEXT }]);
}

export function getIsMarkMissing() {
  const { currentUserId } = getGlobal();
  return Boolean(isFetched && currentUserId && currentUserId !== ownerId && !looks.has(currentUserId)
    && getIsFeatureOn('mgBadges'));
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

export function getHasLook(userId: string) {
  return Boolean(looks.has(userId) && !looks.get(userId)!.isMark);
}

export function getIsTester(userId: string) {
  return testerIds.has(userId);
}

export function getTesterIds() {
  return [...testerIds];
}

// One after another, or a quick second change would bring back the list from before the first
export function setTester(userId: string, isTester: boolean) {
  const result = testersQueue.then(() => changeTesters(userId, isTester));
  testersQueue = result.catch(() => undefined);
  return result;
}

async function changeTesters(userId: string, isTester: boolean) {
  // Another device of the owner could have changed the list. A search may not know the newest message yet
  if (Date.now() - testersChangedAt > OWN_LIST_DELAY) await refresh();
  if (!isOwner) throw new Error('Значок выдаёт только создатель Mirokogram');

  const newIds = new Set(testerIds);
  if (isTester) newIds.add(userId);
  else newIds.delete(userId);
  if (newIds.size > MAX_TESTERS) throw new Error(`Тестеров может быть не больше ${MAX_TESTERS}`);

  const isDone = await callApi('publishLook', {
    username: STORE_USERNAME,
    tag: TAG,
    parts: newIds.size ? [{ text: `${TESTERS_PREFIX}${[...newIds].join(' ')}` }] : [],
    clearedPrefixes: [TESTERS_PREFIX],
  });
  if (!isDone) throw new Error('Не получилось связаться с Telegram. Попробуй ещё раз');
  testersChangedAt = Date.now();
  testerIds = newIds;
  saveCache();
  update();
}

export function getOwnerId() {
  return ownerId;
}

export function getIsStoreOwner() {
  return isOwner;
}

export function toggleHidden(userId: string) {
  toggleLookHidden(userId);
  if (looks.has(userId)) void loadMedia(userId);
  update();
}

export async function removeLook(userId: string) {
  const history = await callApi('fetchStoreHistory', { username: STORE_USERNAME, minId: 0 });
  const ids = history?.filter((message) => message.userId === userId).map(({ id }) => id);
  if (!ids?.length) throw new Error('Сообщения этого человека не нашлись');
  if (!await callApi('deleteStoreMessages', { username: STORE_USERNAME, ids })) {
    throw new Error('Telegram не дал удалить оформление');
  }
  forgetLook(userId);
}

export async function banLook(userId: string) {
  if (!await callApi('banInStore', { username: STORE_USERNAME, userId })) {
    throw new Error('Telegram не дал заблокировать этого человека');
  }
  forgetLook(userId);
}

export async function cleanStore(isFull?: boolean) {
  const { currentUserId } = getGlobal();
  if (!isOwner || !currentUserId) return 0;
  const history = await callApi('fetchStoreHistory', {
    username: STORE_USERNAME, minId: isFull ? 0 : Number(localStorage.getItem(CLEANED_KEY)) || 0,
  });
  if (!history?.length) return 0;

  const flooders = findFlooders(history, currentUserId);
  for (const userId of flooders) {
    await callApi('banInStore', {
      username: STORE_USERNAME, userId, untilDate: Math.floor(Date.now() / 1000) + FLOOD_BAN,
    });
  }
  const rest = history.filter(({ userId }) => !userId || !flooders.includes(userId));
  // Older looks are known from the last search. With them it is seen what the new messages have replaced
  const historyIds = new Set(history.map(({ id }) => id));
  const older = lastMessages.filter(({ id, userId }) => !historyIds.has(id) && !flooders.includes(userId))
    .map(({ id, userId, text }) => ({ id, userId, text, date: 0 }));
  const ids = findJunk([...rest, ...older], getMessageKind, currentUserId);
  if (ids.length && !await callApi('deleteStoreMessages', { username: STORE_USERNAME, ids })) return 0;
  localStorage.setItem(CLEANED_KEY, String(Math.max(...history.map(({ id }) => id))));
  return ids.length + history.length - rest.length;
}

function forgetLook(userId: string) {
  looks.delete(userId);
  saveCache();
  update();
}

function getMessageKind(text: string) {
  if (text.startsWith(LOOK_PREFIX)) return parseLook(text.slice(LOOK_PREFIX.length)) && 'look';
  return getMediaKind(text);
}

function getMediaKind(text: string) {
  const name = text.match(MEDIA_TEXT)?.[1];
  return OWN_MEDIA_KINDS.find((kind) => kind === name);
}

// What is hidden isn't meant for others, so only its place is sent
function cleanHiddenBlock(block: Block): Block {
  return block.type !== 'row' && block.isHidden ? { ...block, title: '', text: '', url: '' } : block;
}

async function buildFileMark(file: Blob) {
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(hash).slice(0, 8)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function getIsLookShown(userId: string) {
  return getIsFeatureOn('othersLooks') && !getIsLookHidden(userId) && !looks.get(userId)?.isMark;
}

async function publish(parts: ApiLookPart[]) {
  const isDone = await callApi('publishLook', {
    username: STORE_USERNAME, tag: TAG, parts, clearedPrefixes: [MEDIA_PREFIX],
  });
  if (!isDone) throw new Error('Общая группа оформлений ещё не создана');
  await refresh();
}

function refreshIfNeeded() {
  if (document.hidden || Date.now() - refreshedAt < REFRESH_INTERVAL) return;
  // An answer that is on its way, unless it has got lost together with the connection
  if (Date.now() - requestedAt < (retryTimer ? RETRY_DELAYS[0] : REQUEST_TIMEOUT)) return;
  window.clearTimeout(retryTimer);
  retryTimer = undefined;
  requestedAt = Date.now();
  refresh().catch(() => {
    window.clearTimeout(retryTimer);
    retryTimer = window.setTimeout(refreshIfNeeded, RETRY_DELAYS[Math.min(retryCount, RETRY_DELAYS.length - 1)]);
    retryCount++;
  });
}

async function refresh() {
  const { currentUserId } = getGlobal();
  const result = await callApi('fetchLooks', {
    username: STORE_USERNAME,
    tag: TAG,
    // The access is given to one account
    reference: reference && reference.userId === currentUserId ? reference : undefined,
  });
  if (!result) throw new Error('Telegram не ответил');
  refreshedAt = Date.now();
  retryCount = 0;
  isStoreMissing = 'isMissing' in result;
  if (!('isMissing' in result)) {
    isFetched = true;
    reference = currentUserId ? { ...result.reference, userId: currentUserId } : undefined;
    lastMessages = result.messages;
    const found = collectLooks(dropFlooders(result.messages));
    // A flood can push the looks of others out of reach, and then the known ones stay
    looks = result.isComplete ? found : new Map([...looks, ...found]);
    ownerId = result.ownerId || ownerId;
    isOwner = result.isOwner;
    readTesters(result.messages, result.isComplete);
    saveCache();
    if (isOwner && getIsFeatureOn('looksGuard')) void cleanStore().catch(() => undefined);
    loadShownMedia();
  }
  update();
}

function readTesters(messages: ApiLookMessage[], isComplete: boolean) {
  if (!ownerId || Date.now() - testersChangedAt < OWN_LIST_DELAY) return;
  const newest = messages.filter(({ userId, text }) => userId === ownerId && text.startsWith(TESTERS_PREFIX))
    .sort((a, b) => b.id - a.id)[0];
  if (newest) testerIds = new Set(newest.text.match(TESTERS_TEXT)?.[1].split(' ').slice(0, MAX_TESTERS));
  else if (isComplete) testerIds.clear();
}

function saveCache() {
  void MAIN_IDB_STORE.set(CACHE_KEY, {
    looks: [...looks], ownerId, testerIds: [...testerIds], reference,
  }).catch(() => undefined);
}

// The newest message of each kind counts
function collectLooks(messages: ApiLookMessage[]) {
  const found = new Map<string, Partial<SharedLook>>();
  messages.slice().sort((a, b) => b.id - a.id).forEach(({ userId, text, documentId, mimeType, size }) => {
    const current = found.get(userId) || {};
    found.set(userId, current);
    if (text.startsWith(LOOK_PREFIX)) {
      if (!current.look) {
        current.look = parseLook(text.slice(LOOK_PREFIX.length));
        current.isMark = text === MARK_TEXT;
      }
      return;
    }
    const kind = getMediaKind(text);
    if (!kind || current[kind] || !documentId || !mimeType) return;
    if (!MEDIA_TYPES.test(mimeType) || !size || size > MAX_MEDIA_SIZE) return;
    if (kind.startsWith('decor') && mimeType.startsWith('video/')) return;
    current[kind] = { documentId, mimeType, size, isOverlay: text.includes(OVERLAY_MARK) };
  });
  return new Map([...found].filter((entry): entry is [string, SharedLook] => Boolean(entry[1].look)));
}

function loadShownMedia() {
  shownIds.forEach((userId) => {
    if (looks.has(userId)) void loadMedia(userId);
  });
}

async function loadMedia(userId: string) {
  if (!isFetched || userId === getGlobal().currentUserId) return;
  if (!getIsLookShown(userId) || !getIsFeatureOn('othersMedia')) return;
  const shared = looks.get(userId)!;
  await Promise.all(OWN_MEDIA_KINDS.map(async (kind) => {
    const source = shared[kind];
    const isUsed = getIsMediaUsed(shared.look, kind) && (openedIds.has(userId) || !PAGE_MEDIA_KINDS.includes(kind));
    if (!source || !isUsed || requestedMedia.has(source.documentId)) return;
    if (downloadedSize + source.size > MAX_SESSION_SIZE) return;
    requestedMedia.add(source.documentId);
    downloadedSize += source.size;
    try {
      const loadedUrl = await mediaLoader.fetch(`document${source.documentId}`, ApiMediaFormat.BlobUrl);
      if (!loadedUrl) throw new Error();
      const isVideo = source.mimeType.startsWith('video/');
      const blob = new Blob([await fetchBlob(loadedUrl)], { type: source.mimeType });
      if (!isVideo) {
        const size = await readImageSize(blob);
        if (!size || Math.max(...size) > MAX_IMAGE_SIDE) return;
      }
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
      downloadedSize -= source.size;
      scheduleMediaRetry();
    }
  }));
}

function scheduleMediaRetry() {
  if (mediaRetryTimer || mediaRetryCount === MAX_MEDIA_RETRIES) return;
  mediaRetryTimer = window.setTimeout(() => {
    mediaRetryTimer = undefined;
    loadShownMedia();
  }, RETRY_DELAYS[mediaRetryCount]);
  mediaRetryCount++;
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
  const hasMedia = getIsFeatureOn('othersMedia');
  const css = !getIsFeatureOn('othersLooks') ? '' : [...looks]
    .filter(([userId]) => userId !== currentUserId && /^\d+$/.test(userId) && getIsLookShown(userId))
    .map(([userId, { look }]) => buildLookRules(look, (hasMedia && media.get(userId)) || {}, {
      avatar: `.mg-a${userId}`,
      name: `.mg-n${userId}`,
      profile: `.mg-p${userId}`,
      row: `.mg-r${userId} > .ListItem-button`,
      page: `.mg-g${userId}`,
    }, isStill)).join('\n');
  if (styleElement.textContent !== css) styleElement.textContent = css;
}
