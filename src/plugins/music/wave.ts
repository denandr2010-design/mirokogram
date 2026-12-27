import { getGlobal } from '../../global';

import type { ApiAudio } from '../../api/types';
import type { ImportedSong } from './songImport';

import { selectPlaybackItem } from '../../global/selectors/audioPlayer';
import * as playbackController from '../../util/audioPlayback/playbackController';
import { createCallbackManager } from '../../util/callbacks';
import { pause } from '../../util/schedulers';
import { EXTERNAL_MARK, isLiveAudio } from './externalMedia';
import {
  getProfileMusic, getQueue, loadChatMusic, playTracks, QUEUE_PEER_ID, searchTelegramMusic, setQueue, shuffleTracks,
} from './library';
import { loadAudiusMusic, loadLikedMusic } from './services';
import {
  getIsBlocked, getIsFresh, getSongKey, getTaste, getTopArtists, initTaste, learn, loadTaste, markSeeded, normalize,
  splitArtists, TASTE_POINTS,
} from './taste';

// A queue that never ends: it is filled further while its last tracks play

export type WaveMode = 'mixed' | 'favorite' | 'new';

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
const BATCH_SIZE = 6;
const MAX_ATTEMPTS = 14;
const SONG_SHARE = 0.4;
const NEW_SHARE = 0.3;
const KNOWN_SCORE = 1.5;
const LOVED_SCORE = 0.5;
const RECENT_ARTISTS = 3;
const SONGS_BATCH = 3;
const MAX_FAILED_SONGS = 6;
const SEARCH_INTERVAL = 250;
const UPCOMING_LIMIT = 12;

const listeners = createCallbackManager();
const searches = new Map<string, Promise<ApiAudio[]>>();

let feed: Feed | undefined;
let mode: WaveMode = 'mixed';
let startId = 0;
let startingKind: FeedKind | undefined;
let lastArtists: string[] = [];
let retryTimer: number | undefined;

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
  return { mode, isOn: getIsCurrent() && feed!.kind === 'wave', isStarting: startingKind === 'wave' };
}

export async function startWave() {
  lastArtists = [];
  return start('wave', loadWaveBatch);
}

/** The current track plays on, only what follows it changes */
export function setWaveMode(nextMode: WaveMode) {
  mode = nextMode;
  if (feed?.kind === 'wave' && getIsCurrent()) {
    const tracks = feed.tracks.slice(0, getPosition(feed) + 1);
    // A new feed, so that a batch on its way for the previous mode is dropped
    feed = { ...feed, tracks, isLoading: false };
    setQueue(tracks);
    void fill();
  }
  listeners.runCallbacks();
}

/** Plays the songs of a moved list one after another and looks each of them up shortly before its turn */
export function playSongs(songs: ImportedSong[]) {
  let index = 0;
  return start('songs', async () => {
    if (index >= songs.length) return undefined;
    // The first one plays as soon as it is found
    const limit = index ? SONGS_BATCH : 1;
    const found: ApiAudio[] = [];
    let failedCount = 0;
    while (index < songs.length && found.length < limit && failedCount < MAX_FAILED_SONGS) {
      const track = await findSong(songs[index]);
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

async function loadWaveBatch() {
  await seed();
  const batch: ApiAudio[] = [];
  const queue = feed?.kind === 'wave' ? feed.tracks : [];
  const keys = new Set(queue.map(getTrackKey));
  const closeKeys = new Set(queue.slice(-UPCOMING_LIMIT).map(getTrackKey));
  let failure: Error | undefined;

  for (let attempt = 0; attempt < MAX_ATTEMPTS && batch.length < BATCH_SIZE; attempt++) {
    // A narrow taste runs out of unheard tracks, then heard ones come again
    const canRepeat = attempt > MAX_ATTEMPTS / 2;
    try {
      const track = await pickTrack(canRepeat ? closeKeys : keys, canRepeat);
      if (!track) continue;
      batch.push(track);
      keys.add(getTrackKey(track));
      closeKeys.add(getTrackKey(track));
      lastArtists = [getMainArtist(track), ...lastArtists].slice(0, RECENT_ARTISTS);
    } catch (err) {
      failure = err as Error;
    }
  }
  if (!batch.length && failure) throw failure;
  return batch;
}

async function pickTrack(keys: Set<string>, canRepeat: boolean) {
  const isNew = mode === 'new' || (mode === 'mixed' && Math.random() < NEW_SHARE);
  const getIsFine = (track: ApiAudio) => {
    const title = getTitle(track);
    return !keys.has(getTrackKey(track)) && !isLiveAudio(track.id) && !getIsBlocked(track.performer, title)
      && (canRepeat || getIsFresh(track.performer, title));
  };
  const getIsRested = (track: ApiAudio) => canRepeat || !lastArtists.includes(getMainArtist(track));

  if (isNew) {
    const tracks = (await loadUnknownTracks()).filter((track) => getIsFine(track) && getIsRested(track));
    if (tracks.length) return pickRandom(tracks);
    if (mode === 'new' && !canRepeat) return undefined;
  }

  const { songs } = getTaste();
  if (songs.length && Math.random() < SONG_SHARE) {
    const song = pickRandom(songs.filter(({ artist, title }) => getIsFresh(artist, title))) || pickRandom(songs);
    const track = song && await findSong(song);
    if (track && getIsFine(track) && getIsRested(track)) return track;
  }

  const artists = getTopArtists().filter(({ name }) => canRepeat || !lastArtists.includes(normalize(name)));
  const loved = artists.filter(({ score }) => score >= LOVED_SCORE);
  const artist = pickWeighted(loved.length ? loved : artists);
  if (!artist) return pickRandom((await loadOwnTracks()).filter(getIsFine));
  const found = await findByArtist(artist.name);
  found.forEach(({ performer }) => learnFeatured(performer));
  return pickRandom(found.filter(getIsFine));
}

// Those who sing with the loved ones come first, then whatever the search finds next to them
async function loadUnknownTracks() {
  const { artists } = getTaste();
  const unknown = Object.values(artists).filter(({ score }) => score > 0 && score < KNOWN_SCORE);
  const guest = pickRandom(unknown);
  if (guest && Math.random() < 0.6) return findByArtist(guest.name);

  const known = pickWeighted(getTopArtists());
  const nearby = known ? await search(known.name) : await loadOwnTracks();
  return nearby.filter(({ performer }) => {
    const score = artists[normalize(splitArtists(performer)[0] || '')]?.score || 0;
    return performer && score >= 0 && score < KNOWN_SCORE;
  });
}

function learnFeatured(performer?: string) {
  const { artists } = getTaste();
  const unknown = splitArtists(performer).filter((name) => !artists[normalize(name)]);
  if (unknown.length) learn(unknown.join(', '), TASTE_POINTS.featured);
}

async function seed() {
  await loadTaste();
  if (getTaste().isSeeded) return;
  const [chats, liked] = await Promise.all([
    loadChatMusic('').then(({ tracks }) => tracks).catch(() => undefined),
    loadLikedMusic(EXTERNAL_MARK).catch(() => []),
  ]);
  getProfileMusic().forEach(({ performer }) => learn(performer, TASTE_POINTS.ownMusic));
  liked.forEach(({ id, performer }) => !isLiveAudio(id) && learn(performer, TASTE_POINTS.liked));
  chats?.forEach(({ performer }) => learn(performer, TASTE_POINTS.chatMusic));
  if (chats) markSeeded();
}

async function loadOwnTracks() {
  const { tracks } = await loadChatMusic('');
  return shuffleTracks([...getProfileMusic(), ...tracks]);
}

async function findByArtist(name: string) {
  const key = normalize(name);
  const isBy = ({ performer }: ApiAudio) => normalize(performer || '').includes(key);
  const found = (await search(name)).filter(isBy);
  if (found.length) return found;
  return (await loadAudiusMusic(name).catch(() => [])).filter(isBy);
}

async function findSong({ artist, title }: ImportedSong) {
  const [mainArtist] = splitArtists(artist);
  const key = getSongKey(artist, title);
  const found = await search(`${mainArtist || artist} ${title}`);
  return found.find((track) => getTrackKey(track) === key)
    || found.find((track) => {
      const [performer, name] = [normalize(track.performer || ''), normalize(getTitle(track))];
      const [, wantedTitle] = key.split('|');
      return performer.includes(normalize(mainArtist || artist)) && Boolean(wantedTitle) && name.includes(wantedTitle);
    });
}

// The chats of the user answer where the common search of Telegram is not available
function search(query: string) {
  let promise = searches.get(query);
  if (!promise) {
    promise = searchTelegramMusic(query).catch(() => []).then(async (found) => (
      found.length ? found : (await loadChatMusic(query)).tracks
    ));
    searches.set(query, promise);
    promise.catch(() => searches.delete(query));
  }
  return promise;
}

function pickWeighted<T extends { score: number }>(items: T[]) {
  // The root keeps a single favourite from filling the whole wave
  const weights = items.map(({ score }) => Math.sqrt(score));
  let left = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
  return items.find((_, index) => {
    left -= weights[index];
    return left <= 0;
  });
}

function pickRandom<T>(items: T[]): T | undefined {
  return items[Math.floor(Math.random() * items.length)];
}

function getTrackKey(track: ApiAudio) {
  return getSongKey(track.performer, getTitle(track));
}

function getMainArtist({ performer }: ApiAudio) {
  return normalize(splitArtists(performer)[0] || '');
}

function getTitle({ title, fileName }: ApiAudio) {
  return title || fileName;
}
