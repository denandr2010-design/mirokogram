import type { ApiAudio } from '../../api/types';
import type { ImportedSong } from './songImport';

import { loadChatMusic, loadFiles, searchTelegramMusic } from './library';
import { loadAudiusMusic } from './services';
import { getSongKey, getTrackKey, getTrackTitle, normalize, splitArtists } from './taste';

// Looks for a song or for an artist in all the places at once

const searches = new Map<string, Promise<ApiAudio[]>>();

export async function findByArtist(name: string) {
  const key = normalize(name);
  const isBy = ({ performer }: ApiAudio) => splitArtists(performer).some((artist) => normalize(artist) === key)
    || normalize(performer || '').includes(key);
  const [files, found] = await Promise.all([loadFiles(), search(name)]);
  const tracks = [...files, ...found].filter(isBy);
  if (tracks.length) return tracks;
  return (await loadAudiusMusic(name).catch(() => [])).filter(isBy);
}

export async function findSong({ artist, title }: ImportedSong) {
  const [mainArtist] = splitArtists(artist);
  const key = getSongKey(artist, title);
  const found = await search(`${mainArtist || artist} ${title}`);
  return found.find((track) => getTrackKey(track) === key)
    || found.find((track) => {
      const [performer, name] = [normalize(track.performer || ''), normalize(getTrackTitle(track))];
      const [, wantedTitle] = key.split('|');
      return performer.includes(normalize(mainArtist || artist)) && Boolean(wantedTitle) && name.includes(wantedTitle);
    });
}

// The chats of the user answer where the common search of Telegram is not available
export function search(query: string) {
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
