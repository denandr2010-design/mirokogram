import { createStore, get, set } from 'idb-keyval';
import { getGlobal } from '../../global';

import type { ApiAudio } from '../../api/types';
import type { ImportedSong } from './songImport';

import { selectPlaybackItem, selectPlaybackMedia } from '../../global/selectors/audioPlayer';
import * as playbackController from '../../util/audioPlayback/playbackController';
import { createCallbackManager } from '../../util/callbacks';
import { isLiveAudio } from './externalMedia';

// What the user likes, learnt from what is listened to and what is skipped. It never leaves the device

type Artist = { name: string; score: number };

type Taste = {
  artists: Record<string, Artist>;
  /** Songs that have been played lately */
  recent: string[];
  blocked: string[];
  /** Moved from other services */
  songs: ImportedSong[];
  isSeeded?: boolean;
};

const STORE = createStore('mirokogram-music-taste', 'taste');
const TASTE_KEY = 'taste';
const SAVE_DELAY = 1500;
const SAMPLE_INTERVAL = 3000;
const MAX_RECENT = 400;
const MAX_ARTISTS = 400;
const MAX_SCORE = 40;
const LISTENED_SHARE = 0.6;
const SKIPPED_SHARE = 0.25;
const MIN_HEARD_TIME = 1500;
const EXTRA_REGEX = /\s*[([][^)\]]*[)\]]|\s+(?:feat|ft)\.?\s.*$/gi;
const ARTISTS_REGEX = /\s*[,;]\s*|\s+(?:&|\/|x|х|feat\.?|ft\.?|vs\.?)\s+/i;

const listeners = createCallbackManager();

let taste: Taste = {
  artists: {}, recent: [], blocked: [], songs: [],
};
let loadPromise: Promise<Taste> | undefined;
let saveTimer: number | undefined;
let sample: { audio: ApiAudio; share: number; startedAt: number } | undefined;
let sampleTimer: number | undefined;

export const TASTE_POINTS = {
  listened: 1, skipped: -0.7, liked: 3, disliked: -5, ownMusic: 2, chatMusic: 0.6, imported: 1, added: 10,
  featured: 0.2,
};

export function loadTaste() {
  loadPromise ||= get<Taste>(TASTE_KEY, STORE).catch(() => undefined).then((saved) => {
    if (saved) taste = { ...taste, ...saved };
    return taste;
  });
  return loadPromise;
}

export function getTaste() {
  return taste;
}

export function subscribeToTaste(callback: NoneToVoidFunction) {
  return listeners.addCallback(callback);
}

export function initTaste() {
  void loadTaste();
  playbackController.subscribe(({ mediaType, isPlaying }) => {
    window.clearInterval(sampleTimer);
    if (mediaType !== 'audio') return;
    takeSample();
    if (isPlaying) sampleTimer = window.setInterval(takeSample, SAMPLE_INTERVAL);
  });
}

/** Moves the artists of a track up or down */
export function learn(performer: string | undefined, points: number) {
  rate(performer, points);
  save();
}

function rate(performer: string | undefined, points: number) {
  splitArtists(performer).forEach((name, index) => {
    const key = normalize(name);
    if (!key) return;
    const score = (taste.artists[key]?.score || 0) + (index ? points / 2 : points);
    taste.artists[key] = { name: taste.artists[key]?.name || name, score: Math.min(MAX_SCORE, score) };
  });
}

export function removeArtist(name: string) {
  delete taste.artists[normalize(name)];
  save();
}

export function blockTrack(audio: ApiAudio) {
  taste.blocked = [getTrackKey(audio), ...taste.blocked].slice(0, MAX_RECENT);
  // A sample of it would count as one more skip
  sample = undefined;
  learn(audio.performer, TASTE_POINTS.disliked);
}

export function importSongs(songs: ImportedSong[]) {
  const liked = songs.filter(({ isDisliked }) => !isDisliked);
  const known = new Set(taste.songs.map(({ artist, title }) => getSongKey(artist, title)));
  const added = liked.filter(({ artist, title }) => !known.has(getSongKey(artist, title)));
  taste.songs = [...added, ...taste.songs];
  added.forEach(({ artist }) => rate(artist, TASTE_POINTS.imported));
  taste.blocked = [
    ...songs.filter(({ isDisliked }) => isDisliked).map(({ artist, title }) => getSongKey(artist, title)),
    ...taste.blocked,
  ];
  save();
  return added.length;
}

export function forgetSongs() {
  taste.songs = [];
  save();
}

export function markSeeded() {
  taste.isSeeded = true;
  save();
}

export function getTopArtists(limit = Infinity) {
  return Object.values(taste.artists)
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** With a depth only the last tracks count as heard */
export function getIsFresh(performer: string | undefined, title: string, depth = MAX_RECENT) {
  const key = getSongKey(performer, title);
  const index = taste.recent.indexOf(key);
  return (index === -1 || index >= depth) && !taste.blocked.includes(key);
}

export function getIsBlocked(performer: string | undefined, title: string) {
  return taste.blocked.includes(getSongKey(performer, title));
}

export function splitArtists(performer = '') {
  return performer.split(ARTISTS_REGEX).map((name) => name.trim()).filter(Boolean);
}

export function getSongKey(performer: string | undefined, title: string) {
  return `${getMainArtist(performer)}|${normalize(title.replace(EXTRA_REGEX, ''))}`;
}

export function getTrackKey(audio: ApiAudio) {
  return getSongKey(audio.performer, getTrackTitle(audio));
}

export function getMainArtist(performer?: string) {
  return normalize(splitArtists(performer)[0] || '');
}

export function getTrackTitle({ title, fileName }: ApiAudio) {
  return title || fileName;
}

export function normalize(text: string) {
  return text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]/gu, '');
}

function takeSample() {
  const global = getGlobal();
  const media = selectPlaybackMedia(global, selectPlaybackItem(global));
  const audio = media?.mediaType === 'audio' && !isLiveAudio(media.id) ? media : undefined;
  if (sample && sample.audio.id !== audio?.id) {
    finishSample();
  }
  if (!audio) return;

  const duration = playbackController.getState().duration || audio.duration;
  const share = duration ? playbackController.getCurrentTime() / duration : 0;
  // The time still belongs to the previous track when a new one has just been chosen
  sample = sample ? { ...sample, share: Math.max(share, sample.share) } : { audio, share: 0, startedAt: Date.now() };
}

function finishSample() {
  const { audio, share, startedAt } = sample!;
  sample = undefined;
  // Leafing through the queue says nothing about the tracks passed by
  if (Date.now() - startedAt < MIN_HEARD_TIME) return;
  const key = getTrackKey(audio);
  taste.recent = [key, ...taste.recent.filter((item) => item !== key)].slice(0, MAX_RECENT);
  if (share >= LISTENED_SHARE) learn(audio.performer, TASTE_POINTS.listened);
  else if (share <= SKIPPED_SHARE) learn(audio.performer, TASTE_POINTS.skipped);
  else save();
}

function save() {
  listeners.runCallbacks();
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(async () => {
    await loadTaste();
    const artists = Object.entries(taste.artists);
    if (artists.length > MAX_ARTISTS) {
      taste.artists = Object.fromEntries(
        artists.sort(([, a], [, b]) => Math.abs(b.score) - Math.abs(a.score)).slice(0, MAX_ARTISTS),
      );
    }
    await set(TASTE_KEY, taste, STORE).catch(() => undefined);
  }, SAVE_DELAY);
}
