import type { ApiAudio } from '../../api/types';

// Tracks from outside Telegram go through the same player as its own. Their ids carry a mark, and every address the
// player asks for by such an id is answered from here.

export const EXTERNAL_MARK = 'mgx';
export const LIVE_MARK = `${EXTERNAL_MARK}r-`;

type ExternalMedia = { audioUrl: string; coverUrl?: string };

const HASH_REGEX = new RegExp(`^document(${EXTERNAL_MARK}[\\w-]+)`);
const COVER_SIZES = [{ width: 320, height: 320, type: 'm' as const }];
const SERVICE_TITLES: Record<string, string> = {
  a: 'Audius', i: 'Архив свободной музыки', r: 'Радио', f: 'Мои файлы',
};
const mediaById = new Map<string, ExternalMedia>();
const coverUrlsById = new Map<string, string>();

export function isExternalAudio(id: string) {
  return id.startsWith(EXTERNAL_MARK);
}

export function registerExternalMedia(id: string, media: ExternalMedia) {
  mediaById.set(id, media);
}

/** A picture kept on the device for a track of Telegram */
export function registerCover(id: string, cover: Blob) {
  if (!coverUrlsById.has(id)) coverUrlsById.set(id, URL.createObjectURL(cover));
}

export function getRegisteredCover(id: string) {
  return coverUrlsById.get(id);
}

export function getExternalMediaUrl(mediaHash: string) {
  const id = mediaHash.match(HASH_REGEX)?.[1];
  const media = id ? mediaById.get(id) : undefined;
  if (!media) return undefined;
  return mediaHash.includes('?size=') ? media.coverUrl : media.audioUrl;
}

/** A radio station goes on without an end and can't be rewound */
export function isLiveAudio(id: string) {
  return id.startsWith(LIVE_MARK);
}

export function getServiceTitle(id: string) {
  return SERVICE_TITLES[id[EXTERNAL_MARK.length]];
}

export function buildExternalTrack(
  id: string, title: string, performer: string | undefined, duration: number, hasCover: boolean, size = 0,
): ApiAudio {
  return {
    mediaType: 'audio',
    id,
    size,
    mimeType: 'audio/mpeg',
    fileName: title,
    title,
    performer,
    duration: Math.round(duration),
    thumbnailSizes: hasCover ? COVER_SIZES : undefined,
  };
}
