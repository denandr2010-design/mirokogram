import { createStore, get, set } from 'idb-keyval';
import { getGlobal } from '../../global';

import type { ApiAudio } from '../../api/types';

import { selectChat } from '../../global/selectors';
import { createCallbackManager } from '../../util/callbacks';
import { callApi } from '../../api/gramjs';
import { EXTERNAL_MARK, isLiveAudio, registerCover } from './externalMedia';
import { findSong } from './finder';
import { getKnownTrack, getTrackOrigin, type TrackOrigin } from './knownTracks';
import { loadFiles } from './library';
import { type AudiusTrack, buildTrack, fromAudius, getServiceTrack, type ServiceTrack } from './services';
import {
  getSongKey, getTrackKey, getTrackTitle, learn, TASTE_POINTS,
} from './taste';

// Hearts of tracks from everywhere, kept on the device

export type LikedTrack = Omit<ServiceTrack, 'audioUrl'> & {
  /** Only services have a lasting address, Telegram and own files are looked up again */
  audioUrl?: string;
  cover?: Blob;
  origin?: TrackOrigin;
};

const LIKES = createStore('mirokogram-music-likes', 'likes');
const AUDIUS_LIKES_KEY = 'liked';
const LIKES_KEY = 'likedTracks';
const FILE_MARK = `${EXTERNAL_MARK}f-`;
const COVER_SIDE = 240;
const COVER_QUALITY = 0.8;

const listeners = createCallbackManager();

let likes: LikedTrack[] = [];
let ids = new Set<string>();
let keys = new Set<string>();
let loadPromise: Promise<LikedTrack[]> | undefined;

export function loadLikes() {
  loadPromise ||= Promise.all([
    get<LikedTrack[]>(LIKES_KEY, LIKES), get<AudiusTrack[]>(AUDIUS_LIKES_KEY, LIKES),
  ]).catch((): [undefined, undefined] => [undefined, undefined]).then(([saved, audius]) => {
    setLikes(saved || (audius || []).map(fromAudius));
    return likes;
  });
  return loadPromise;
}

/** Songs without radio stations */
export function getLikes() {
  return likes.filter(({ id }) => !isLiveAudio(id));
}

export function subscribeToLikes(callback: NoneToVoidFunction) {
  return listeners.addCallback(callback);
}

/** The same song from another place is liked too */
export function getIsLiked(audio: ApiAudio) {
  return ids.has(audio.id) || Boolean(audio.performer && keys.has(getTrackKey(audio)));
}

export async function toggleLike(audio: ApiAudio, coverUrl?: string) {
  await loadLikes();
  if (getIsLiked(audio)) {
    const key = getTrackKey(audio);
    setLikes(likes.filter((track) => track.id !== audio.id && (!audio.performer || getLikedKey(track) !== key)));
    await save();
    return;
  }

  const { id, performer, duration } = audio;
  setLikes([
    getServiceTrack(id) || { id, title: getTrackTitle(audio), performer, duration, origin: getTrackOrigin(id) },
    ...likes,
  ]);
  if (!isLiveAudio(id)) learn(performer, TASTE_POINTS.liked);
  await save();

  // Files of Telegram are gone after a restart, so the list keeps small pictures of its own
  const cover = coverUrl && !getServiceTrack(id) ? await shrinkCover(coverUrl).catch(() => undefined) : undefined;
  if (!cover || !ids.has(id)) return;
  setLikes(likes.map((track) => (track.id === id ? { ...track, cover } : track)));
  await save();
}

export function buildLikedAudio(track: LikedTrack): ApiAudio {
  const { id, title, performer, duration, audioUrl, cover } = track;
  if (audioUrl) return buildTrack({ ...track, audioUrl });
  if (cover) registerCover(id, cover);
  return getKnownTrack(id) || {
    mediaType: 'audio', id, size: 0, mimeType: 'audio/mpeg', fileName: title, title, performer, duration,
  };
}

/** A track that can be played right now */
export async function resolveLike(track: LikedTrack): Promise<ApiAudio | undefined> {
  const { id, title, performer, audioUrl, cover, origin } = track;
  if (audioUrl) return buildLikedAudio(track);
  if (id.startsWith(FILE_MARK)) return (await loadFiles()).find((file) => file.id === id);
  if (cover) registerCover(id, cover);
  return getKnownTrack(id)
    || (origin && await loadByOrigin(origin, id).catch(() => undefined))
    || findSong({ artist: performer || '', title });
}

async function loadByOrigin({ chatId, messageId }: TrackOrigin, id: string) {
  const chat = selectChat(getGlobal(), chatId);
  if (!chat || chat.isProtected) return undefined;
  const result = await callApi('fetchMessage', { chat, messageId });
  const audio = result && result !== 'MESSAGE_DELETED' ? result.message.content.audio : undefined;
  return audio?.id === id ? audio : undefined;
}

function setLikes(next: LikedTrack[]) {
  likes = next;
  ids = new Set(likes.map(({ id }) => id));
  keys = new Set(likes.filter(({ performer }) => performer).map(getLikedKey));
  listeners.runCallbacks();
}

function getLikedKey({ performer, title }: LikedTrack) {
  return getSongKey(performer, title);
}

async function save() {
  await set(LIKES_KEY, likes, LIKES).catch(() => undefined);
}

async function shrinkCover(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = COVER_SIDE;
  canvas.height = COVER_SIDE;
  const { naturalWidth: width, naturalHeight: height } = image;
  const side = Math.min(width, height);
  canvas.getContext('2d')!.drawImage(
    image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, COVER_SIDE, COVER_SIDE,
  );
  return new Promise<Blob | undefined>((resolve) => {
    canvas.toBlob((blob) => resolve(blob || undefined), 'image/jpeg', COVER_QUALITY);
  });
}
