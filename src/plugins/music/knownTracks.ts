import type { ApiAudio } from '../../api/types';

// Telegram gives out a file only to those who have received its message or a search result in this session. The place
// a track comes from lets it be asked for again later.

export type TrackOrigin = { chatId: string; messageId: number };

const tracksById = new Map<string, ApiAudio>();
const originsById = new Map<string, TrackOrigin>();

export function rememberTrack(audio: ApiAudio, origin?: TrackOrigin) {
  tracksById.set(audio.id, audio);
  if (origin) originsById.set(audio.id, origin);
}

export function getKnownTrack(id: string) {
  return tracksById.get(id);
}

export function findKnownTrack(getIsFine: (track: ApiAudio) => boolean) {
  return Array.from(tracksById.values()).find(getIsFine);
}

export function getTrackOrigin(id: string) {
  return originsById.get(id);
}
