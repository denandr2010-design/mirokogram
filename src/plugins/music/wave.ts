import { getGlobal } from '../../global';

import type { ApiAudio } from '../../api/types';
import type { ImportedSong } from './songImport';

import { selectPlaybackItem } from '../../global/selectors/audioPlayer';
import * as playbackController from '../../util/audioPlayback/playbackController';
import { createCallbackManager } from '../../util/callbacks';
import { pause } from '../../util/schedulers';
import { EXTERNAL_MARK, isLiveAudio } from './externalMedia';
import { findByArtist, findSong, search } from './finder';
import { getIsForWave } from './junk';
import {
  getProfileMusic, getQueue, loadChatMusic, playTracks, QUEUE_PEER_ID, setQueue, type SharedOffset,
} from './library';
import { getLikes, type LikedTrack, loadLikes, resolveLike } from './likes';
import { loadArchiveMusic, loadAudiusMusic } from './services';
import { getArtistTags, loadSimilarArtists } from './similar';
import {
  getIsBlocked, getIsFresh, getMainArtist, getTaste, getTopArtists, getTrackKey, getTrackTitle, initTaste, learn,
  loadTaste, markSeeded, normalize, splitArtists, TASTE_POINTS,
} from './taste';

// A queue that never ends: it is filled further while its last tracks play. A station says where its tracks come from,
// and the taste says which of them

export type Station = { kind: 'mixed' | 'favorite' | 'new' | 'chats' | 'open' } | { kind: 'style'; artist: string };

type SourceKey = 'loved' | 'liked' | 'imported' | 'similar' | 'nearby' | 'chats' | 'open';

type Found = { tracks: ApiAudio[]; reason: string };

type FeedKind = 'wave' | 'songs';

type Feed = {
  kind: FeedKind;
  /** Gives nothing at all once there is nothing left */
  loadMore: () => Promise<ApiAudio[] | undefined>;
  /** The list written by the feed. Any other one in its place means that the user plays something else */
  tracks: ApiAudio[];
  isLoading?: boolean;
  isOver?: boolean;
};

const AHEAD_COUNT = 4;
const KEPT_BEHIND = 30;
const RETRY_DELAY = 15000;
const START_TIMEOUT = 25000;
// The first track plays as soon as it is found
const FIRST_BATCH_SIZE = 1;
const BATCH_SIZE = 5;
const MAX_ATTEMPTS = 16;
const KNOWN_SCORE = 1.5;
const LOVED_SCORE = 0.5;
const DISLIKED_SCORE = -1;
const RECENT_ARTISTS = 3;
const SONGS_BATCH = 3;
const MAX_FAILED_SONGS = 6;
const SEARCH_INTERVAL = 250;
const UPCOMING_LIMIT = 12;
const MAX_CHAT_PAGES = 12;
const TAGGED_ARTISTS = 12;
const ARCHIVE_SHARE = 0.25;
// Loved songs come back sooner than all the others
const LIKED_REST_SHARE = 0.6;
const MAX_LIKED_REST = 150;
// Artists at the top of the list are closer to the one it is made for
const CLOSENESS = 1.6;

const SOURCES: Record<SourceKey, (station: Station) => Promise<Found | undefined>> = {
  loved: findLoved,
  liked: findLiked,
  imported: findImported,
  similar: findSimilar,
  nearby: findNearby,
  chats: findInChats,
  open: findOpen,
};
const WEIGHTS: Record<Station['kind'], Partial<Record<SourceKey, number>>> = {
  mixed: {
    loved: 32, liked: 14, imported: 10, similar: 26, nearby: 6, chats: 6, open: 6,
  },
  favorite: { liked: 50, loved: 32, imported: 18 },
  new: { similar: 62, nearby: 18, open: 20 },
  chats: { chats: 1 },
  open: { open: 1 },
  style: { loved: 40, similar: 60 },
};

const listeners = createCallbackManager();
const reasons = new Map<string, string>();

let feed: Feed | undefined;
let station: Station = { kind: 'mixed' };
let startId = 0;
let startingKind: FeedKind | undefined;
let lastArtists: string[] = [];
let retryTimer: number | undefined;
let chatTracks: ApiAudio[] = [];
let chatOffset: SharedOffset | undefined;
let chatPagesCount = 0;

export function initWave() {
  initTaste();
  playbackController.subscribe(() => {
    void fill();
    listeners.runCallbacks();
  });
}

export function subscribeToWave(callback: NoneToVoidFunction) {
  return listeners.addCallback(callback);
}

export function getWaveState() {
  return { station, isOn: getIsCurrent() && feed!.kind === 'wave', isStarting: startingKind === 'wave' };
}

export function getStationKey(current: Station) {
  return current.kind === 'style' ? `style:${normalize(current.artist)}` : current.kind;
}

/** Why the wave has chosen the track */
export function getWaveReason(id: string) {
  return reasons.get(id);
}

export function startWave(next: Station = station) {
  station = next;
  lastArtists = [];
  let limit = FIRST_BATCH_SIZE;
  return start('wave', () => {
    const size = limit;
    limit = BATCH_SIZE;
    return loadWaveBatch(next, size);
  });
}

/** Plays the songs of a moved list one after another and looks each of them up shortly before its turn */
export function playSongs(songs: ImportedSong[]) {
  return playInOrder(songs, findSong);
}

export function playLikes(tracks: LikedTrack[]) {
  return playInOrder(tracks, resolveLike);
}

function playInOrder<T>(items: T[], find: (item: T) => Promise<ApiAudio | undefined>) {
  let index = 0;
  return start('songs', async () => {
    if (index >= items.length) return undefined;
    // The first one plays as soon as it is found
    const limit = index ? SONGS_BATCH : 1;
    const found: ApiAudio[] = [];
    let failedCount = 0;
    while (index < items.length && found.length < limit && failedCount < MAX_FAILED_SONGS) {
      const track = await find(items[index]);
      index += 1;
      if (track) found.push(track);
      else failedCount += 1;
      await pause(SEARCH_INTERVAL);
    }
    return found;
  });
}

async function start(kind: FeedKind, loadMore: Feed['loadMore']) {
  startId += 1;
  const id = startId;
  startingKind = kind;
  listeners.runCallbacks();
  let tracks: ApiAudio[] | undefined;
  try {
    // Without a connection requests wait for it and never fail
    tracks = await Promise.race([loadMore(), pause(START_TIMEOUT).then(() => Promise.reject(new Error('No answer')))]);
  } finally {
    if (id === startId) {
      startingKind = undefined;
      if (tracks?.length) {
        feed = { kind, loadMore, tracks };
        playTracks(tracks);
      }
      listeners.runCallbacks();
    }
  }
  return id !== startId || Boolean(tracks?.length);
}

async function fill() {
  const current = feed;
  if (!current || current.isLoading || current.isOver || !getIsCurrent()) return;

  const position = getPosition(current);
  if (current.tracks.length - 1 - position >= AHEAD_COUNT) return;

  current.isLoading = true;
  let added: ApiAudio[] | undefined;
  try {
    added = await current.loadMore();
  } catch {
    // Without the network the queue is filled a bit later
    scheduleRetry(current);
    return;
  }
  current.isLoading = false;
  if (feed !== current || !getIsCurrent()) return;
  if (!added) {
    current.isOver = true;
    return;
  }

  // A track that comes again leaves its old place, as the queue can't hold it twice
  const currentPosition = getPosition(current);
  const upcoming = current.tracks.slice(currentPosition);
  const next = added.filter(({ id }) => upcoming.every((track) => track.id !== id));
  if (!next.length) {
    scheduleRetry(current);
    return;
  }
  const behind = current.tracks.slice(Math.max(0, currentPosition - KEPT_BEHIND), currentPosition)
    .filter(({ id }) => next.every((track) => track.id !== id));
  current.tracks = [...behind, ...upcoming, ...next];
  setQueue(current.tracks);
}

function scheduleRetry(current: Feed) {
  current.isLoading = true;
  window.clearTimeout(retryTimer);
  retryTimer = window.setTimeout(() => {
    current.isLoading = false;
    void fill();
  }, RETRY_DELAY);
}

function getPosition({ tracks }: Feed) {
  const item = selectPlaybackItem(getGlobal());
  return tracks.findIndex(({ id }) => item?.type === 'savedMusic' && id === item.audioId);
}

function getIsCurrent() {
  const item = selectPlaybackItem(getGlobal());
  if (!feed || item?.type !== 'savedMusic' || item.peerId !== QUEUE_PEER_ID) return false;
  const queue = getQueue();
  return queue.length === feed.tracks.length && queue.every(({ id }, index) => id === feed!.tracks[index].id);
}

async function loadWaveBatch(current: Station, size: number) {
  await seed();
  const batch: ApiAudio[] = [];
  const queue = feed?.kind === 'wave' ? feed.tracks : [];
  const seenKeys = new Set(queue.map(getTrackKey));
  const closeKeys = new Set(queue.slice(-UPCOMING_LIMIT).map(getTrackKey));
  // A source without anything new isn't asked again for this batch
  const emptySources = new Set<SourceKey>();
  let failure: Error | undefined;

  for (let attempt = 0; attempt < MAX_ATTEMPTS && batch.length < size; attempt++) {
    const keys = getSourceKeys(current).filter((key) => !emptySources.has(key));
    // A narrow taste runs out of unheard tracks, then heard ones come again
    const canRepeat = attempt > MAX_ATTEMPTS / 2 || !keys.length;
    const source = pickSource(current, keys.length ? keys : getSourceKeys(current));
    if (!source) break;
    try {
      const found = await SOURCES[source](current);
      const track = found && pickRandom(found.tracks.filter((item) => (
        getIsFine(item, canRepeat ? closeKeys : seenKeys, canRepeat, source)
      )));
      if (!track) {
        if (!canRepeat) emptySources.add(source);
        continue;
      }
      batch.push(track);
      reasons.set(track.id, found.reason);
      seenKeys.add(getTrackKey(track));
      closeKeys.add(getTrackKey(track));
      lastArtists = [getMainArtist(track.performer), ...lastArtists].slice(0, RECENT_ARTISTS);
    } catch (err) {
      emptySources.add(source);
      failure = err as Error;
    }
  }
  if (!batch.length && failure) throw failure;
  return batch;
}

function getIsFine(track: ApiAudio, keys: Set<string>, canRepeat: boolean, source: SourceKey) {
  const title = getTrackTitle(track);
  if (keys.has(getTrackKey(track)) || isLiveAudio(track.id) || !getIsForWave(track)) return false;
  if (getIsBlocked(track.performer, title)) return false;
  if (canRepeat) return true;
  const rested = station.kind === 'style' ? lastArtists.slice(0, 1) : lastArtists;
  if (rested.includes(getMainArtist(track.performer))) return false;
  return getIsFresh(track.performer, title, source === 'liked' ? getLikedRest() : undefined);
}

function getSourceKeys(current: Station) {
  return Object.keys(WEIGHTS[current.kind]) as SourceKey[];
}

function pickSource(current: Station, keys: SourceKey[]) {
  return pickWeighted(keys.map((key) => ({ key, weight: WEIGHTS[current.kind][key]! })), ({ weight }) => weight)?.key;
}

async function findLoved(current: Station) {
  const name = current.kind === 'style' ? current.artist : pickLoved();
  if (!name) return undefined;
  const tracks = await findByArtist(name);
  tracks.forEach(({ performer }) => learnFeatured(performer));
  return { tracks, reason: current.kind === 'style' ? `В стиле ${name}` : `Тебе нравится ${name}` };
}

async function findLiked() {
  const likes = await loadLikes().then(getLikes);
  const rest = getLikedRest();
  const like = pickRandom(likes.filter(({ performer, title }) => getIsFresh(performer, title, rest)))
    || pickRandom(likes);
  const track = like && await resolveLike(like);
  return track && { tracks: [track], reason: 'Из понравившихся' };
}

async function findImported() {
  const { songs } = getTaste();
  const song = pickRandom(songs.filter(({ artist, title }) => getIsFresh(artist, title))) || pickRandom(songs);
  const track = song && await findSong(song);
  return track && { tracks: [track], reason: 'Из твоей Яндекс Музыки' };
}

async function findSimilar(current: Station) {
  const base = current.kind === 'style' ? current.artist : pickLoved();
  if (!base) return undefined;
  const { artists } = getTaste();
  const maxScore = current.kind === 'new' ? KNOWN_SCORE : Infinity;
  const names = (await loadSimilarArtists(base)).filter((name) => {
    const score = artists[normalize(name)]?.score || 0;
    return score > DISLIKED_SCORE && score < maxScore;
  });
  const name = names[Math.floor(Math.random() ** CLOSENESS * names.length)];
  if (!name) return findNearby(current);
  return { tracks: await findByArtist(name), reason: `Похоже на ${base}` };
}

// Those who sing with the loved ones, and whatever the search finds next to them
async function findNearby(current: Station) {
  const { artists } = getTaste();
  const guest = current.kind === 'style' ? undefined
    : pickRandom(Object.values(artists).filter(({ score }) => score > 0 && score < KNOWN_SCORE));
  if (guest && Math.random() < 0.5) {
    return { tracks: await findByArtist(guest.name), reason: 'Поёт вместе с теми, кого ты слушаешь' };
  }

  const known = current.kind === 'style' ? current.artist : pickLoved();
  if (!known) return undefined;
  const tracks = (await search(known)).filter(({ performer }) => {
    const score = artists[getMainArtist(performer)]?.score || 0;
    return performer && score >= 0 && score < KNOWN_SCORE;
  });
  return { tracks, reason: `Рядом с ${known}` };
}

async function findInChats() {
  const hasFresh = chatTracks.some(({ performer, title, fileName }) => getIsFresh(performer, title || fileName));
  if (!chatPagesCount || (!hasFresh && chatOffset && chatPagesCount < MAX_CHAT_PAGES)) {
    const { tracks, nextOffset } = await loadChatMusic('', chatOffset);
    chatTracks = [...chatTracks, ...tracks];
    chatOffset = nextOffset;
    chatPagesCount += 1;
  }
  const { artists } = getTaste();
  const tracks = [...getProfileMusic(), ...chatTracks].filter(({ performer }) => (
    (artists[getMainArtist(performer)]?.score || 0) > DISLIKED_SCORE
  ));
  return { tracks, reason: 'Из твоих чатов' };
}

// Independent music, by the genres of the loved artists as soon as they are known
async function findOpen() {
  const tag = pickRandom(getTopArtists(TAGGED_ARTISTS).flatMap(({ name }) => getArtistTags(name))) || '';
  const isArchive = Math.random() < ARCHIVE_SHARE;
  const tracks = await (isArchive ? loadArchiveMusic(tag) : loadAudiusMusic(tag));
  return { tracks, reason: `Свободная музыка${tag && `: ${tag}`}` };
}

function pickLoved() {
  const artists = getTopArtists().filter(({ name }) => !lastArtists.includes(normalize(name)));
  const loved = artists.filter(({ score }) => score >= LOVED_SCORE);
  // The root keeps a single favourite from filling the whole wave
  return pickWeighted(loved.length ? loved : artists, ({ score }) => Math.sqrt(score))?.name;
}

function learnFeatured(performer?: string) {
  const { artists } = getTaste();
  const unknown = splitArtists(performer).filter((name) => !artists[normalize(name)]);
  if (unknown.length) learn(unknown.join(', '), TASTE_POINTS.featured);
}

async function seed() {
  await loadTaste();
  if (getTaste().isSeeded) return;
  const [chats, likes] = await Promise.all([
    loadChatMusic('').then(({ tracks }) => tracks).catch(() => undefined), loadLikes(),
  ]);
  getProfileMusic().forEach(({ performer }) => learn(performer, TASTE_POINTS.ownMusic));
  likes.forEach(({ id, performer }) => (
    id.startsWith(EXTERNAL_MARK) && !isLiveAudio(id) && learn(performer, TASTE_POINTS.liked)
  ));
  chats?.forEach(({ performer }) => learn(performer, TASTE_POINTS.chatMusic));
  if (chats) markSeeded();
}

function getLikedRest() {
  return Math.min(MAX_LIKED_REST, Math.floor(getLikes().length * LIKED_REST_SHARE));
}

function pickWeighted<T>(items: T[], getWeight: (item: T) => number) {
  const weights = items.map(getWeight);
  let left = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
  return items.find((_, index) => {
    left -= weights[index];
    return left <= 0;
  });
}

function pickRandom<T>(items: T[]): T | undefined {
  return items[Math.floor(Math.random() * items.length)];
}
