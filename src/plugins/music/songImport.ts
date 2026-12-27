import { unzip } from '../../util/unzip';

// Lists of songs from other services: archives of Yandex, exports of the services that move playlists, plain text

export type ImportedSong = { artist: string; title: string; isDisliked?: boolean };

const TITLE_KEYS = [
  'title', 'trackname', 'tracktitle', 'songname', 'songtitle', 'name', 'track', 'song', 'названиетрека', 'название',
  'трек', 'песня',
];
const ARTIST_KEYS = [
  'artist', 'artists', 'artistname', 'artistnames', 'artistsnames', 'trackartist', 'performer', 'исполнитель',
  'исполнители', 'артист', 'артисты',
];
const FILE_REGEX = /\.(json|csv|tsv|xml|txt|m3u8?|zip)$/i;
const DISLIKE_REGEX = /dislike|дизлайк|не\s?нрав/i;
const LINE_REGEX = /^(?:\d+[.)]\s+)?(.+?)\s+[-–—]\s+(.+)$/;
const DELIMITERS = [',', ';', '\t'];
const MAX_SONGS = 5000;

export async function readSongFiles(files: File[], password: string) {
  const songs: ImportedSong[] = [];
  for (const file of files) {
    if (/\.zip$/i.test(file.name)) {
      const entries = await unzip(file, password, (name) => FILE_REGEX.test(name) && !/\.zip$/i.test(name));
      entries.forEach(({ name, data }) => songs.push(...parseSongs(decode(data), name)));
    } else {
      songs.push(...parseSongs(decode(new Uint8Array(await file.arrayBuffer())), file.name));
    }
  }
  return getUnique(songs);
}

export function parseSongs(source: string, name = ''): ImportedSong[] {
  const text = source.replace(/^\uFEFF/, '').trim();
  const isDisliked = DISLIKE_REGEX.test(name) || undefined;
  let songs: ImportedSong[] | undefined;
  if (/^[[{]/.test(text)) songs = parseJson(text, isDisliked);
  else if (text.startsWith('<')) songs = parseXml(text);
  else songs = parseTable(text);
  songs ||= parseLines(text);
  return isDisliked ? songs.map((song) => ({ ...song, isDisliked })) : songs;
}

function parseJson(text: string, isDisliked?: boolean) {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    // One object on a line
    root = text.split('\n').map((line) => {
      try {
        return JSON.parse(line) as unknown;
      } catch {
        return undefined;
      }
    });
  }
  const songs: ImportedSong[] = [];
  collect(root, songs, isDisliked);
  return songs;
}

function collect(node: unknown, songs: ImportedSong[], isDisliked?: boolean) {
  if (Array.isArray(node)) {
    node.forEach((item) => collect(item, songs, isDisliked));
    return;
  }
  if (!node || typeof node !== 'object') return;

  const fields = Object.entries(node);
  const artist = toNames(pick(fields, ARTIST_KEYS));
  const title = pick(fields, TITLE_KEYS);
  if (artist && typeof title === 'string' && title.trim()) {
    songs.push({ artist, title: title.trim(), isDisliked });
    return;
  }
  fields.forEach(([key, value]) => collect(value, songs, isDisliked || DISLIKE_REGEX.test(key) || undefined));
}

function parseXml(text: string) {
  const songs: ImportedSong[] = [];
  const root = new DOMParser().parseFromString(text, 'text/xml');
  root.querySelectorAll('*').forEach((element) => {
    const fields = [
      ...Array.from(element.children, (child): [string, string] => [child.nodeName, child.textContent?.trim() || '']),
      ...Array.from(element.attributes, ({ name, value }): [string, string] => [name, value]),
    ];
    const artist = pick(fields, ARTIST_KEYS);
    const title = pick(fields, TITLE_KEYS);
    if (artist && title) songs.push({ artist: String(artist), title: String(title) });
  });
  return songs;
}

function parseTable(text: string) {
  const [header] = text.split('\n', 1);
  const delimiter = DELIMITERS.find((item) => {
    const names = splitRow(header, item).map(normalizeKey);
    return names.some((name) => ARTIST_KEYS.includes(name)) && names.some((name) => TITLE_KEYS.includes(name));
  });
  if (!delimiter) return undefined;

  const names = splitRow(header, delimiter);
  return splitRows(text).slice(1).flatMap((row) => {
    const values = splitRow(row, delimiter);
    const fields = names.map((name, index): [string, string] => [name, values[index]?.trim() || '']);
    const artist = pick(fields, ARTIST_KEYS);
    const title = pick(fields, TITLE_KEYS);
    return artist && title ? [{ artist: String(artist), title: String(title) }] : [];
  });
}

function parseLines(text: string) {
  return text.split('\n').flatMap((line) => {
    const plain = line.replace(/^#EXTINF:[^,]*,/, '').replace(/\.(mp3|m4a|flac|wav|ogg)$/i, '').trim();
    const [, artist, title] = plain.startsWith('#') ? [] : plain.match(LINE_REGEX) || [];
    return artist ? [{ artist: artist.trim(), title: title.trim() }] : [];
  });
}

// A quoted value may hold line breaks
function splitRows(text: string) {
  const rows: string[] = [];
  let row = '';
  let isQuoted = false;
  for (const char of text) {
    if (char === '"') isQuoted = !isQuoted;
    if (char === '\n' && !isQuoted) {
      rows.push(row);
      row = '';
    } else {
      row += char;
    }
  }
  return row ? [...rows, row] : rows;
}

function splitRow(row: string, delimiter: string) {
  const values: string[] = [];
  let value = '';
  let isQuoted = false;
  for (let i = 0; i < row.length; i++) {
    if (row[i] === '"') {
      if (isQuoted && row[i + 1] === '"') value += row[i++];
      else isQuoted = !isQuoted;
    } else if (row[i] === delimiter && !isQuoted) {
      values.push(value);
      value = '';
    } else {
      value += row[i];
    }
  }
  return [...values, value.replace(/\r$/, '')];
}

function pick<T>(fields: [string, T][], keys: string[]) {
  for (const key of keys) {
    const value = fields.find(([name]) => normalizeKey(name) === key)?.[1];
    if (value) return value;
  }
  return undefined;
}

function toNames(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) return value.map(toNames).filter(Boolean).join(', ');
  if (value && typeof value === 'object') return toNames(pick(Object.entries(value), ['name', 'title', 'artistname']));
  return '';
}

function normalizeKey(key: string) {
  return key.toLowerCase().replace(/[^\p{L}]/gu, '');
}

function getUnique(songs: ImportedSong[]) {
  const seen = new Set<string>();
  return songs.filter(({ artist, title }) => {
    const key = `${artist}|${title}`.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, MAX_SONGS);
}

function decode(bytes: Uint8Array) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1251').decode(bytes);
  }
}
