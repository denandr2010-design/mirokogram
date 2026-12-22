import {
  createStore, del, entries, get, set,
} from 'idb-keyval';
import { getActions, getGlobal, setGlobal } from '../../global';

import type { ApiAudio, ApiBotInlineMediaResult, ApiBotInlineResult, ApiMessage } from '../../api/types';

import { GLOBAL_SEARCH_SLICE } from '../../config';
import { fetchChatByUsername } from '../../global/actions/api/chats';
import { addMessages, addUserStatuses } from '../../global/reducers';
import { selectChat, selectPeer, selectUser } from '../../global/selectors';
import { makeTrackKeyFromItem } from '../../global/selectors/audioPlayer';
import { parseAudioMetadata } from '../../util/audio';
import * as playbackController from '../../util/audioPlayback/playbackController';
import { callApi } from '../../api/gramjs';
import { EXTERNAL_MARK, registerExternalMedia } from './externalMedia';
import { registerEmbeddedLyrics } from './lyrics';

export type MusicSource = 'telegram' | 'audius' | 'files';

export type SharedOffset = { rate?: number; id?: number; peerId?: string };

type StoredFile = {
  title: string;
  performer?: string;
  duration: number;
  date: number;
  data: Blob;
  cover?: Blob;
  lyrics?: string;
};

type AudiusTrack = {
  id: string;
  title: string;
  duration: number;
  user?: { name?: string };
  artwork?: Record<string, string>;
  is_streamable?: boolean;
  is_stream_gated?: boolean;
};

// A playlist of a peer that doesn't exist: the player takes the next and the previous tracks from it by itself
export const QUEUE_PEER_ID = 'mirokogram-queue';

const FILES = createStore('mirokogram-music', 'files');
const LIKES = createStore('mirokogram-music-likes', 'likes');
const LIKES_KEY = 'liked';
const AUDIUS_URL = 'https://api.audius.co/v1';
const APP_NAME = 'Mirokogram';
const COVER_SIZES = [{ width: 320, height: 320, type: 'm' as const }];

const coverUrls = new Map<string, Promise<string | undefined>>();
let likedTracks: AudiusTrack[] | undefined;
const fileUrls = new Set<string>();
const audiusById = new Map<string, AudiusTrack>();

export function playTracks(tracks: ApiAudio[], startId?: string) {
  if (!tracks.length) return;
  const audioId = startId || tracks[0].id;
  let global = getGlobal();
  global = {
    ...global,
    users: {
      ...global.users,
      savedMusicByPeerId: {
        ...global.users.savedMusicByPeerId,
        [QUEUE_PEER_ID]: {
          byId: Object.fromEntries(tracks.map((track) => [track.id, track])),
          ids: tracks.map(({ id }) => id),
          count: tracks.length,
          isFullyLoaded: true,
          isLoaded: true,
        },
      },
    },
  };
  setGlobal(global);

  const item = { type: 'savedMusic' as const, peerId: QUEUE_PEER_ID, audioId };
  playbackController.prepareTrackSwitch(makeTrackKeyFromItem(item));
  getActions().openAudioPlayer({ item, source: { type: 'savedMusic', peerId: QUEUE_PEER_ID } });
}

export function shuffleTracks(tracks: ApiAudio[]) {
  const shuffled = tracks.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

// Telegram

export async function loadChatMusic(query: string, offset?: SharedOffset) {
  const offsetPeer = offset?.peerId ? selectPeer(getGlobal(), offset.peerId) : undefined;
  const result = await callApi('searchMessagesGlobal', {
    query,
    type: 'audio',
    limit: GLOBAL_SEARCH_SLICE,
    offsetRate: offset?.rate,
    offsetId: offset?.id,
    offsetPeer,
  });
  if (!result) throw new Error('Не получилось загрузить музыку из чатов');

  let global = getGlobal();
  global = addMessages(global, result.messages);
  global = addUserStatuses(global, result.userStatusesById);
  setGlobal(global);

  return {
    tracks: getUniqueTracks(result.messages
      .filter((message: ApiMessage) => !message.isProtected && !selectChat(global, message.chatId)?.isProtected)
      .map((message: ApiMessage) => message.content.audio)),
    nextOffset: result.messages.length && result.nextOffsetId ? {
      rate: result.nextOffsetRate, id: result.nextOffsetId, peerId: result.nextOffsetPeerId,
    } : undefined,
  };
}

// The same search over the public music of Telegram that the attachment menu has
export async function searchTelegramMusic(query: string): Promise<ApiAudio[]> {
  let global = getGlobal();
  const username = global.appConfig.musicSearchUsername;
  if (!username) return [];
  const botChat = await fetchChatByUsername(global, username);
  global = getGlobal();
  const bot = botChat && selectUser(global, botChat.id);
  const chat = selectChat(global, global.currentUserId!) || botChat;
  if (!bot || !chat) return [];

  const result = await callApi('fetchInlineBotResults', { bot, chat, query });
  return getUniqueTracks((result?.results || []).map(getInlineAudio));
}

export function getProfileMusic() {
  const global = getGlobal();
  const music = global.currentUserId ? global.users.savedMusicByPeerId[global.currentUserId] : undefined;
  return music ? music.ids.map((id) => music.byId[id]).filter(Boolean) : [];
}

function getInlineAudio(result: ApiBotInlineResult | ApiBotInlineMediaResult) {
  return 'audio' in result ? result.audio : undefined;
}

export function getUniqueTracks(tracks: (ApiAudio | undefined)[]) {
  const ids = new Set<string>();
  return tracks.filter((track): track is ApiAudio => {
    if (!track || ids.has(track.id)) return false;
    ids.add(track.id);
    return true;
  });
}

// Audius: an open music service, free to listen and with no account

export async function loadAudiusMusic(query: string) {
  const path = query ? `tracks/search?query=${encodeURIComponent(query)}&` : 'tracks/trending?';
  const response = await fetch(`${AUDIUS_URL}/${path}app_name=${APP_NAME}`).catch(() => undefined);
  if (!response?.ok) throw new Error('Audius сейчас не отвечает. Проверь интернет или попробуй с VPN.');
  const { data } = await response.json() as { data?: AudiusTrack[] };
  return (data || []).filter((track) => track.is_streamable !== false && !track.is_stream_gated).map(buildAudiusTrack);
}

export async function loadLikedMusic() {
  if (!likedTracks) likedTracks = await get<AudiusTrack[]>(LIKES_KEY, LIKES).catch(() => undefined) || [];
  return likedTracks.map(buildAudiusTrack);
}

export function getIsLiked(id: string) {
  return Boolean(likedTracks?.some((track) => buildAudiusId(track.id) === id));
}

export async function toggleLike(id: string) {
  await loadLikedMusic();
  const track = audiusById.get(id);
  if (!track) return;
  likedTracks = getIsLiked(id) ? likedTracks!.filter((current) => current.id !== track.id) : [track, ...likedTracks!];
  await set(LIKES_KEY, likedTracks, LIKES).catch(() => undefined);
}

function buildAudiusId(id: string) {
  return `${EXTERNAL_MARK}a-${id}`;
}

function buildAudiusTrack(track: AudiusTrack): ApiAudio {
  const id = buildAudiusId(track.id);
  const { artwork } = track;
  audiusById.set(id, track);
  registerExternalMedia(id, {
    audioUrl: `${AUDIUS_URL}/tracks/${encodeURIComponent(track.id)}/stream?app_name=${APP_NAME}`,
    coverUrl: artwork?.['480x480'] || artwork?.['150x150'] || artwork?.['1000x1000'],
  });
  return buildExternalTrack(id, track.title, track.user?.name, track.duration, Boolean(artwork));
}

// Own files

export async function loadFiles() {
  const stored = await entries<string, StoredFile>(FILES).catch(() => []);
  return stored.sort(([, a], [, b]) => b.date - a.date).map(([id, file]) => buildFileTrack(id, file));
}

export async function addFiles(files: File[]) {
  let addedCount = 0;
  for (const file of files) {
    const url = URL.createObjectURL(file);
    try {
      const { title, performer, duration, coverUrl, lyrics } = await parseAudioMetadata(url)
        .catch((): Awaited<ReturnType<typeof parseAudioMetadata>> => ({}));
      const cover = coverUrl ? await (await fetch(coverUrl)).blob() : undefined;
      if (coverUrl) URL.revokeObjectURL(coverUrl);
      const stored: StoredFile = {
        title: title || file.name.replace(/\.[^.]+$/, ''),
        performer,
        duration: Math.round(duration || await measureDuration(url)),
        date: Date.now() + addedCount,
        data: new Blob([file], { type: file.type || 'audio/mpeg' }),
        cover,
        lyrics,
      };
      await set(`${EXTERNAL_MARK}f-${stored.date}-${addedCount}`, stored, FILES);
      addedCount += 1;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return addedCount;
}

export async function removeFile(id: string) {
  await del(id, FILES);
}

function buildFileTrack(id: string, { title, performer, duration, data, cover, lyrics }: StoredFile) {
  if (!fileUrls.has(id)) {
    fileUrls.add(id);
    if (lyrics) registerEmbeddedLyrics(id, lyrics);
    registerExternalMedia(id, {
      audioUrl: URL.createObjectURL(data), coverUrl: cover && URL.createObjectURL(cover),
    });
  }
  return buildExternalTrack(id, title, performer, duration, Boolean(cover), data.size);
}

function measureDuration(url: string) {
  return new Promise<number>((resolve) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => resolve(Number.isFinite(audio.duration) ? audio.duration : 0);
    audio.onerror = () => resolve(0);
    audio.src = url;
  });
}

function buildExternalTrack(
  id: string, title: string, performer: string | undefined, duration: number, hasCover: boolean, size = 0,
): ApiAudio {
  return {
    mediaType: 'audio',
    id,
    size,
    mimeType: 'audio/mpeg',
    fileName: title,
    title,
    performer,
    duration: Math.round(duration),
    thumbnailSizes: hasCover ? COVER_SIZES : undefined,
  };
}

// The page shows only pictures of its own, so a cover of another site is fetched into one

export function loadExternalCover(url: string) {
  if (url.startsWith('blob:')) return Promise.resolve<string | undefined>(url);
  let promise = coverUrls.get(url);
  if (!promise) {
    promise = fetch(url)
      .then((response) => (response.ok ? response.blob() : undefined))
      .then((blob) => blob && URL.createObjectURL(blob))
      .catch(() => undefined);
    coverUrls.set(url, promise);
  }
  return promise;
}
