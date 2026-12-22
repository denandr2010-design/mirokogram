// Tracks from outside Telegram go through the same player as its own. Their ids carry a mark, and every address the
// player asks for by such an id is answered from here.

export const EXTERNAL_MARK = 'mgx';

type ExternalMedia = { audioUrl: string; coverUrl?: string };

const HASH_REGEX = new RegExp(`^document(${EXTERNAL_MARK}[\\w-]+)`);
const mediaById = new Map<string, ExternalMedia>();

export function isExternalAudio(id: string) {
  return id.startsWith(EXTERNAL_MARK);
}

export function registerExternalMedia(id: string, media: ExternalMedia) {
  mediaById.set(id, media);
}

export function getExternalMediaUrl(mediaHash: string) {
  const id = mediaHash.match(HASH_REGEX)?.[1];
  const media = id ? mediaById.get(id) : undefined;
  if (!media) return undefined;
  return mediaHash.includes('?size=') ? media.coverUrl : media.audioUrl;
}
