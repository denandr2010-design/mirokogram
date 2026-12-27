import { createStore, get, set } from 'idb-keyval';

import type { ApiAudio } from '../../api/types';

import { buildExternalTrack, EXTERNAL_MARK, LIVE_MARK, registerExternalMedia } from './externalMedia';
import { learn, TASTE_POINTS } from './taste';

// Open music services: free to listen, with no account and no key

type ServiceTrack = {
  id: string;
  title: string;
  performer?: string;
  duration: number;
  audioUrl: string;
  coverUrl?: string;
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

type ArchiveFile = {
  name: string;
  title?: string;
  creator?: string;
  artist?: string;
  track?: string;
  length?: string;
  format?: string;
  source?: string;
};

type ArchiveAlbum = {
  metadata?: { identifier: string; title?: string; creator?: string | string[] };
  files?: ArchiveFile[];
};

type RadioStation = {
  stationuuid: string;
  name: string;
  url_resolved: string;
  favicon?: string;
  tags?: string;
  country?: string;
  codec?: string;
  hls?: number;
};

const LIKES = createStore('mirokogram-music-likes', 'likes');
const AUDIUS_LIKES_KEY = 'liked';
const LIKES_KEY = 'likedTracks';

const AUDIUS_URL = 'https://api.audius.co/v1';
const APP_NAME = 'Mirokogram';

const ARCHIVE_URL = 'https://archive.org';
// Netlabels put their releases there under free licenses
const ARCHIVE_COLLECTION = 'collection:netlabels AND mediatype:audio';
const ARCHIVE_ALBUMS = 10;
const ARCHIVE_ALBUM_TRACKS = 6;
const ARCHIVE_POPULAR_PAGES = 20;

const RADIO_LIST_URL = 'https://all.api.radio-browser.info/json/servers';
const RADIO_LIMIT = 40;
const RADIO_FORMATS = new Set(['MP3', 'AAC', 'AAC+']);

const tracksById = new Map<string, ServiceTrack>();
let likedTracks: ServiceTrack[] | undefined;
let radioUrlPromise: Promise<string> | undefined;

export async function loadAudiusMusic(query: string) {
  const path = query ? `tracks/search?query=${encodeURIComponent(query)}&` : 'tracks/trending?';
  const { data } = await request<{ data?: AudiusTrack[] }>(`${AUDIUS_URL}/${path}app_name=${APP_NAME}`, 'Audius');
  return (data || []).filter((track) => track.is_streamable !== false && !track.is_stream_gated)
    .map((track) => buildTrack(fromAudius(track)));
}

export async function loadArchiveMusic(query: string) {
  const words = query.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  const params = new URLSearchParams({
    q: words ? `${ARCHIVE_COLLECTION} AND (${words})` : ARCHIVE_COLLECTION,
    'fl[]': 'identifier',
    'sort[]': 'downloads desc',
    rows: String(ARCHIVE_ALBUMS),
    // Without a search there is something new every time
    page: words ? '1' : String(1 + Math.floor(Math.random() * ARCHIVE_POPULAR_PAGES)),
    output: 'json',
  });
  const { response } = await request<{ response?: { docs?: { identifier: string }[] } }>(
    `${ARCHIVE_URL}/advancedsearch.php?${params.toString()}`, 'Архив',
  );
  const albums = await Promise.all((response?.docs || []).map(({ identifier }) => (
    request<ArchiveAlbum>(`${ARCHIVE_URL}/metadata/${encodeURIComponent(identifier)}`, 'Архив').catch(() => undefined)
  )));
  return albums.flatMap((album) => (album ? fromArchive(album) : [])).map(buildTrack);
}

export async function loadRadio(query: string) {
  if (query) return [{ tracks: await searchRadio({ name: query }) }];
  const [local, world] = await Promise.all([searchRadio({ language: 'russian' }), searchRadio({})]);
  return [{ title: 'На русском', tracks: local }, { title: 'Популярное в мире', tracks: world }];
}

/** The service asks to tell what is listened to, its lists of popular stations are made of that */
export function countRadioPlay(id: string) {
  if (!id.startsWith(LIVE_MARK)) return;
  void getRadioUrl().then((url) => fetch(`${url}/json/url/${id.slice(LIVE_MARK.length)}`)).catch(() => undefined);
}

export async function loadLikedMusic(prefix: string) {
  if (!likedTracks) {
    const [saved, audius] = await Promise.all([
      get<ServiceTrack[]>(LIKES_KEY, LIKES), get<AudiusTrack[]>(AUDIUS_LIKES_KEY, LIKES),
    ]).catch(() => []);
    likedTracks = saved || (audius || []).map(fromAudius);
  }
  return likedTracks.filter(({ id }) => id.startsWith(prefix)).map(buildTrack);
}

export function getIsLiked(id: string) {
  return Boolean(likedTracks?.some((track) => track.id === id));
}

export async function toggleLike(id: string) {
  await loadLikedMusic(id);
  const track = tracksById.get(id);
  if (!track) return;
  const wasLiked = getIsLiked(id);
  likedTracks = wasLiked ? likedTracks!.filter((current) => current.id !== id) : [track, ...likedTracks!];
  if (!wasLiked && !id.startsWith(LIVE_MARK)) learn(track.performer, TASTE_POINTS.liked);
  await set(LIKES_KEY, likedTracks, LIKES).catch(() => undefined);
}

function buildTrack(track: ServiceTrack): ApiAudio {
  const { id, title, performer, duration, audioUrl, coverUrl } = track;
  tracksById.set(id, track);
  registerExternalMedia(id, { audioUrl, coverUrl });
  return buildExternalTrack(id, title, performer, duration, Boolean(coverUrl));
}

function fromAudius({ id, title, user, duration, artwork }: AudiusTrack): ServiceTrack {
  return {
    id: `${EXTERNAL_MARK}a-${id}`,
    title,
    performer: user?.name,
    duration,
    audioUrl: `${AUDIUS_URL}/tracks/${encodeURIComponent(id)}/stream?app_name=${APP_NAME}`,
    coverUrl: artwork?.['480x480'] || artwork?.['150x150'] || artwork?.['1000x1000'],
  };
}

function fromArchive({ metadata, files }: ArchiveAlbum): ServiceTrack[] {
  if (!metadata) return [];
  const { identifier, creator } = metadata;
  const albumArtist = Array.isArray(creator) ? creator[0] : creator;
  const songs = (files || []).filter(({ name }) => name.toLowerCase().endsWith('.mp3'));
  // Next to the files of the author there are copies made of them
  const originals = songs.filter(({ source }) => source === 'original');
  return (originals.length ? originals : songs).slice(0, ARCHIVE_ALBUM_TRACKS).map((file) => ({
    id: `${EXTERNAL_MARK}i-${toId(`${identifier}/${file.name}`)}`,
    title: file.title || file.name.replace(/\.mp3$/i, '').replace(/_/g, ' '),
    performer: file.artist || file.creator || albumArtist,
    duration: parseLength(file.length),
    audioUrl: `${ARCHIVE_URL}/download/${encodeURIComponent(identifier)}/${
      file.name.split('/').map(encodeURIComponent).join('/')}`,
    coverUrl: `${ARCHIVE_URL}/services/img/${encodeURIComponent(identifier)}`,
  }));
}

async function searchRadio(filter: Record<string, string>) {
  const params = new URLSearchParams({
    ...filter, limit: String(RADIO_LIMIT), order: 'clickcount', reverse: 'true', hidebroken: 'true', is_https: 'true',
  });
  const stations = await request<RadioStation[]>(
    `${await getRadioUrl()}/json/stations/search?${params.toString()}`, 'Радио',
  );
  return stations.filter(({ url_resolved: url, codec, hls }) => (
    url?.startsWith('https:') && !hls && RADIO_FORMATS.has(codec || '')
  )).map((station) => buildTrack({
    id: `${LIVE_MARK}${station.stationuuid}`,
    title: station.name.trim(),
    performer: station.tags?.split(',').slice(0, 2).join(', ') || station.country || 'Радио',
    duration: 0,
    audioUrl: station.url_resolved,
    coverUrl: station.favicon?.startsWith('https:') ? station.favicon : undefined,
  }));
}

// The service consists of several servers and asks not to go to the same one all the time
function getRadioUrl() {
  radioUrlPromise ||= request<{ name: string }[]>(RADIO_LIST_URL, 'Радио').then((servers) => {
    const names = Array.from(new Set(servers.map(({ name }) => name)));
    if (!names.length) throw new Error('Радио сейчас не отвечает');
    return `https://${names[Math.floor(Math.random() * names.length)]}`;
  });
  radioUrlPromise.catch(() => {
    radioUrlPromise = undefined;
  });
  return radioUrlPromise;
}

async function request<T>(url: string, name: string) {
  const response = await fetch(url).catch(() => undefined);
  if (!response?.ok) throw new Error(`${name} сейчас не отвечает. Проверь интернет или попробуй с VPN.`);
  return await response.json() as T;
}

function parseLength(length = '') {
  const parts = length.split(':').map(Number);
  return parts.some(Number.isNaN) ? 0 : parts.reduce((total, part) => total * 60 + part, 0);
}

// Ids get into the addresses of the player, where only plain characters are allowed
function toId(text: string) {
  return Array.from(new TextEncoder().encode(text), (byte) => byte.toString(36).padStart(2, '0')).join('');
}
