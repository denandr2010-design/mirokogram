import { ApiMediaFormat } from '../../api/types';

import { ACCOUNT_QUERY } from '../../config';
import * as mediaLoader from '../mediaLoader';

// Videos are streamed through the service worker, and Safari may refuse such a stream though the file is fine. Then the
// file is taken whole.

const STREAM_PATH = '/progressive/';
const MAX_SIZE = 60 * 1024 * 1024;
const HEAD_SIZE = 64 * 1024;
const CODECS = ['avc1', 'avc3', 'hvc1', 'hev1', 'dvh1', 'av01', 'vp09', 'vp08', 'mp4v'];

const retypedUrls = new Map<string, string>();

/** Another address of the same video, or nothing when there is nothing else to try */
export async function loadWholeVideo(url: string) {
  if (url.startsWith('blob:')) return fixType(url);
  if (!url.includes(STREAM_PATH)) return undefined;

  const { pathname, searchParams } = new URL(url);
  if (Number(searchParams.get('fileSize')) > MAX_SIZE) return undefined;
  searchParams.delete(ACCOUNT_QUERY);
  const query = searchParams.toString();
  const hash = `${pathname.split(STREAM_PATH)[1]}${query ? `?${query}` : ''}`;
  const blobUrl = await mediaLoader.fetch(hash, ApiMediaFormat.BlobUrl);
  return blobUrl ? await fixType(blobUrl) || blobUrl : undefined;
}

/** What the video is made with, for telling why it can't be played */
export async function describeVideo(url: string) {
  if (!url.startsWith('blob:')) return undefined;
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const text = new TextDecoder('latin1').decode(bytes);
  const codec = CODECS.find((name) => text.includes(name));
  if (!codec) return getRealType(bytes);
  // The byte after the version is the profile of H.264, and 4:4:4 ones are not for phones
  const configAt = codec.startsWith('avc') ? text.indexOf('avcC') : -1;
  return configAt < 0 ? codec : `${codec}, профиль ${bytes[configAt + 5]}`;
}

async function fixType(blobUrl: string) {
  if (retypedUrls.has(blobUrl)) return retypedUrls.get(blobUrl);
  const blob = await (await fetch(blobUrl)).blob();
  const type = getRealType(new Uint8Array(await blob.slice(0, HEAD_SIZE).arrayBuffer()));
  if (!type || type === blob.type) return undefined;
  const url = URL.createObjectURL(new Blob([blob], { type }));
  retypedUrls.set(blobUrl, url);
  return url;
}

function getRealType(bytes: Uint8Array) {
  const start = String.fromCharCode(...bytes.subarray(0, 12));
  if (start.slice(4, 8) === 'ftyp') return start.slice(8, 10) === 'qt' ? 'video/quicktime' : 'video/mp4';
  if (start.startsWith('\x1A\x45\xDF\xA3')) return 'video/webm';
  if (start.startsWith('GIF8')) return 'image/gif';
  return undefined;
}
