import { getGlobal } from '../global';

import type { ApiMessage, ApiPhoto, ApiVideo } from '../api/types';
import { ApiMediaFormat } from '../api/types';

import { GLOBAL_SEARCH_SLICE } from '../config';
import { getMediaHash } from '../global/helpers';
import { selectChat, selectPeer, selectUser } from '../global/selectors';
import { isUserId } from '../util/entities/ids';
import * as mediaLoader from '../util/mediaLoader';
import { callApi } from '../api/gramjs';

// Photos that people have sent to the user are open to the site, unlike the library of the phone. They fill the gallery.
// Those of channels, groups and bots would only litter it.

export type TelegramPhoto = {
  id: string;
  date: number;
  media: ApiPhoto | ApiVideo;
  isVideo: boolean;
};

type Offset = { rate?: number; id?: number; peerId?: string };

const FRESH_TIME = 60000;
const MAX_VIDEO_SIZE = 100 * 1024 * 1024;

let photos: TelegramPhoto[] = [];
let nextOffset: Offset | undefined;
let loadedAt = 0;
let loading: Promise<TelegramPhoto[]> | undefined;

export function getTelegramPhotos() {
  return photos;
}

export function loadTelegramPhotos() {
  if (Date.now() - loadedAt < FRESH_TIME) return Promise.resolve(photos);
  return load();
}

export function loadMoreTelegramPhotos() {
  return nextOffset ? load(nextOffset) : Promise.resolve(photos);
}

export async function downloadTelegramPhoto({ id, media, isVideo }: TelegramPhoto) {
  const hash = getMediaHash(media, isVideo ? 'download' : 'full');
  const url = media.blobUrl || (hash && await mediaLoader.fetch(hash, ApiMediaFormat.BlobUrl));
  if (!url) throw new Error('Не получилось скачать фото');
  const blob = await (await fetch(url)).blob();
  const type = media.mediaType === 'video' ? media.mimeType : 'image/jpeg';
  return new File([blob], `${id.replace(/\W/g, '_')}.${isVideo ? 'mp4' : 'jpg'}`, { type });
}

function load(offset?: Offset) {
  loading ||= loadPage(offset).finally(() => {
    loading = undefined;
  });
  return loading;
}

async function loadPage(offset?: Offset) {
  const result = await callApi('searchMessagesGlobal', {
    query: '',
    type: 'media',
    context: 'users',
    limit: GLOBAL_SEARCH_SLICE,
    offsetRate: offset?.rate,
    offsetId: offset?.id,
    offsetPeer: offset?.peerId ? selectPeer(getGlobal(), offset.peerId) : undefined,
  });
  if (!result) return photos;

  const found = result.messages.map(buildPhoto).filter(Boolean);
  const known = new Set((offset ? photos : []).map(({ id }) => id));
  photos = [...(offset ? photos : []), ...found.filter(({ id }) => !known.has(id))];
  nextOffset = result.messages.length && result.nextOffsetId
    ? { rate: result.nextOffsetRate, id: result.nextOffsetId, peerId: result.nextOffsetPeerId } : undefined;
  if (!offset) loadedAt = Date.now();
  return photos;
}

function buildPhoto({
  chatId, id, date, isOutgoing, isProtected, content,
}: ApiMessage): TelegramPhoto | undefined {
  const user = selectUser(getGlobal(), chatId);
  if (isOutgoing || !isUserId(chatId)) return undefined;
  if (user && (user.isSelf || user.isSupport || user.type === 'userTypeBot')) return undefined;

  // What can't be saved or disappears after viewing isn't sent on either
  if (isProtected || content.ttlSeconds || selectChat(getGlobal(), chatId)?.isProtected) return undefined;
  const { photo, video } = content;
  const media = photo || (video && !video.isRound && !video.isGif && video.size <= MAX_VIDEO_SIZE ? video : undefined);
  return media && { id: `tg-${chatId}-${id}`, date: date * 1000, media, isVideo: Boolean(video && !photo) };
}
