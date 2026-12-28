import { createStore, get, set } from 'idb-keyval';

import { pause } from '../../util/schedulers';
import { normalize } from './taste';

// Who sounds like whom, by what people all over the world listen to together. MusicBrainz knows the artist by a name,
// ListenBrainz tells who is near. Both are open and ask for no account

type ArtistInfo = { similar: string[]; tags: string[]; date: number };

type FoundArtist = { id: string; name: string; tags?: { name: string; count: number }[] };

type Recording = { similar_artist_mbid: string; similar_artist_name?: string };

const STORE = createStore('mirokogram-music-artists', 'artists');
const SEARCH_URL = 'https://musicbrainz.org/ws/2/artist/';
const SIMILAR_URL = 'https://api.listenbrainz.org/1/lb-radio/artist/';
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;
// The first service allows one request a second
const REQUEST_INTERVAL = 1100;
const FAILURE_PAUSE = 10 * 60 * 1000;
const SIMILAR_LIMIT = 18;
const TAGS_LIMIT = 4;

const infos = new Map<string, Promise<ArtistInfo | undefined>>();
const loadedInfos = new Map<string, ArtistInfo>();

let queue: Promise<unknown> = Promise.resolve();
let failedAt = 0;

export async function loadSimilarArtists(name: string) {
  return (await loadArtistInfo(name))?.similar || [];
}

/** Only for artists that have been looked up already */
export function getArtistTags(name: string) {
  return loadedInfos.get(normalize(name))?.tags || [];
}

function loadArtistInfo(name: string) {
  const key = normalize(name);
  let promise = infos.get(key);
  if (!promise) {
    promise = readArtistInfo(key, name).catch(() => {
      infos.delete(key);
      return undefined;
    });
    infos.set(key, promise);
  }
  return promise;
}

async function readArtistInfo(key: string, name: string) {
  const saved = await get<ArtistInfo>(key, STORE).catch(() => undefined);
  const info = saved && Date.now() - saved.date < MAX_AGE ? saved : await requestArtistInfo(key, name);
  loadedInfos.set(key, info);
  if (info !== saved) await set(key, info, STORE).catch(() => undefined);
  return info;
}

async function requestArtistInfo(key: string, name: string): Promise<ArtistInfo> {
  const date = Date.now();
  if (date - failedAt < FAILURE_PAUSE) throw new Error('Similar artists are not available');

  const search = queue.then(() => {
    const params = new URLSearchParams({ query: `artist:"${name.replace(/["\\]/g, ' ')}"`, fmt: 'json', limit: '5' });
    return request<{ artists?: FoundArtist[] }>(`${SEARCH_URL}?${params.toString()}`);
  });
  queue = search.catch(() => undefined).then(() => pause(REQUEST_INTERVAL));
  // The best match comes first, others may only have the name in common
  const artist = (await search).artists?.find((current) => normalize(current.name) === key);
  if (!artist) return { similar: [], tags: [], date };

  const params = new URLSearchParams({
    mode: 'easy',
    max_similar_artists: String(SIMILAR_LIMIT),
    max_recordings_per_artist: '1',
    pop_begin: '0',
    pop_end: '100',
  });
  const recordings = await request<Record<string, Recording[]>>(`${SIMILAR_URL}${artist.id}?${params.toString()}`);
  const names = Object.values(recordings).flat()
    .filter((recording) => recording?.similar_artist_name && recording.similar_artist_mbid !== artist.id)
    .map((recording) => recording.similar_artist_name!);
  const tags = (artist.tags || []).filter(({ count }) => count > 0).sort((a, b) => b.count - a.count)
    .slice(0, TAGS_LIMIT).map((tag) => tag.name);
  return { similar: Array.from(new Set(names)), tags, date };
}

async function request<T>(url: string) {
  const response = await fetch(url).catch(() => undefined);
  if (!response?.ok) {
    failedAt = Date.now();
    throw new Error('Similar artists are not available');
  }
  return await response.json() as T;
}
