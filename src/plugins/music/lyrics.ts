import type { ApiAudio } from '../../api/types';

export type LyricsLine = { time: number; text: string };

export type Lyrics = { lines?: LyricsLine[]; text?: string };

type FoundLyrics = {
  trackName?: string;
  artistName?: string;
  duration?: number;
  plainLyrics?: string;
  syncedLyrics?: string;
};

const SEARCH_URL = 'https://lrclib.net/api/search';
const SYNC_TOLERANCE = 3;
const MIN_LINES = 3;
const LINE_REGEX = /^((?:\[\d+:\d+(?:[.:]\d+)?\])+)(.*)$/;
const TIME_REGEX = /\[(\d+):(\d+(?:[.:]\d+)?)\]/g;
const EXTRA_REGEX = /\s*[([][^)\]]*[)\]]|\s+(?:feat|ft)\.?\s.*$|\.(?:mp3|m4a|flac|wav|ogg)$/gi;
const VERSION_REGEX = /slowed|sped|speed|nightcore|reverb|remix|live|ремикс/i;

const embeddedById = new Map<string, string>();
const lyricsById = new Map<string, Promise<Lyrics | undefined>>();

export function registerEmbeddedLyrics(id: string, text: string) {
  embeddedById.set(id, text);
}

export function loadLyrics(audio: ApiAudio) {
  let promise = lyricsById.get(audio.id);
  if (!promise) {
    const embedded = embeddedById.get(audio.id);
    promise = embedded ? Promise.resolve(buildLyrics(embedded)) : findLyrics(audio);
    lyricsById.set(audio.id, promise);
    // A failed request is made again when the text is opened next time
    promise.catch(() => lyricsById.delete(audio.id));
  }
  return promise;
}

export function getLineIndex(lines: LyricsLine[], time: number) {
  let index = -1;
  while (index + 1 < lines.length && lines[index + 1].time <= time) index += 1;
  return index;
}

export function parseSyncedLyrics(source: string): LyricsLine[] {
  const lines = source.split(/\r?\n/).flatMap((row) => {
    const [, stamps, text] = row.trim().match(LINE_REGEX) || [];
    if (!stamps) return [];
    return Array.from(stamps.matchAll(TIME_REGEX), ([, minutes, seconds]) => (
      { time: Number(minutes) * 60 + Number(seconds.replace(':', '.')), text: text.trim() }
    ));
  });
  return lines.sort((a, b) => a.time - b.time);
}

function buildLyrics(source: string): Lyrics {
  const lines = parseSyncedLyrics(source);
  return lines.length >= MIN_LINES ? { lines } : { text: source.trim() };
}

async function findLyrics({ title, performer, fileName, duration }: ApiAudio): Promise<Lyrics | undefined> {
  let name = cleanName(title || fileName);
  let artist = cleanName(performer || '');
  if (!artist) {
    const [first, ...rest] = name.split(/\s+[-–—]\s+/);
    if (rest.length) [artist, name] = [first, rest.join(' ')];
  }
  if (!name) return undefined;

  // Several artists are written in as many ways, the first one is enough
  const [mainArtist] = artist.split(/\s*(?:,|&|;|\/|\sx\s)\s*/i);
  let found = await search({ track_name: name, ...(mainArtist && { artist_name: mainArtist }) });
  if (!found.length && mainArtist) {
    found = (await search({ q: `${mainArtist} ${name}` }))
      .filter((item) => isAlike(item.trackName, name) && isAlike(item.artistName, mainArtist));
  }
  if (!found.length) return undefined;

  const byDuration = found.slice().sort((a, b) => getDistance(a, duration) - getDistance(b, duration));
  const synced = byDuration.find((item) => item.syncedLyrics && getDistance(item, duration) <= SYNC_TOLERANCE);
  const isOtherVersion = VERSION_REGEX.test(`${title || ''} ${fileName}`);
  if (synced && !isOtherVersion) {
    const lines = parseSyncedLyrics(synced.syncedLyrics!);
    if (lines.length >= MIN_LINES) return { lines };
  }

  const plain = byDuration.find(({ plainLyrics, syncedLyrics }) => plainLyrics || syncedLyrics);
  const text = plain?.plainLyrics
    || (plain && parseSyncedLyrics(plain.syncedLyrics!).map((line) => line.text).join('\n'));
  return text ? { text: text.trim() } : undefined;
}

async function search(params: Record<string, string>): Promise<FoundLyrics[]> {
  const response = await fetch(`${SEARCH_URL}?${new URLSearchParams(params).toString()}`);
  if (!response.ok) throw new Error(`Lyrics: ${response.status}`);
  const found = await response.json() as unknown;
  return Array.isArray(found) ? found : [];
}

function cleanName(name: string) {
  return name.replace(EXTRA_REGEX, '').replace(/_/g, ' ').trim();
}

function getDistance(item: FoundLyrics, duration: number) {
  return Math.abs((item.duration || 0) - duration);
}

function isAlike(first: string | undefined, second: string) {
  const [a, b] = [first || '', second].map((name) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
  return Boolean(a && b) && (a.includes(b) || b.includes(a));
}
