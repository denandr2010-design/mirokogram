import type { AlphaVideoRequest, AlphaVideoResponse } from '../../lib/alphaVideo/alphaVideo.worker';

import { IS_ANDROID, IS_IOS, IS_SAFARI, IS_WEBM_SUPPORTED } from '../../util/browser/windowEnvironment';
import { fetchBlob } from '../../util/files';

type Callbacks = Record<AlphaVideoResponse['type'], NoneToVoidFunction | undefined>;

/** Safari fills transparent places of a WebM video, see `decodeClip` */
export const HAS_OPAQUE_WEBM = IS_WEBM_SUPPORTED && (IS_IOS || IS_SAFARI);
const CAN_DECODE = 'VideoDecoder' in window && 'transferControlToOffscreen' in HTMLCanvasElement.prototype;
export const CAN_PLAY_ALPHA_VIDEO = HAS_OPAQUE_WEBM && CAN_DECODE;
/** A phone can't afford many small videos at once, but the same frames on canvases cost it little */
export const CAN_DRAW_SMALL_VIDEOS = IS_WEBM_SUPPORTED && CAN_DECODE && (IS_IOS || IS_ANDROID);

const callbacksById = new Map<number, Callbacks>();
let worker: Worker | undefined;
let lastId = 0;

export function startAlphaVideo(
  canvas: HTMLCanvasElement, { url, side, loopLimit }: { url: string; side: number; loopLimit?: number },
  callbacks: Callbacks,
) {
  const id = ++lastId;
  const offscreen = canvas.transferControlToOffscreen();
  let isPlaying = false;
  let isStarted = false;
  callbacksById.set(id, callbacks);

  fetchBlob(url).then((file) => {
    if (!callbacksById.has(id)) return;
    isStarted = true;
    send({
      type: 'start', id, canvas: offscreen, key: url, file, side, loopLimit,
    }, [offscreen]);
    if (isPlaying) send({ type: 'toggle', id, isPlaying });
  }).catch(() => callbacksById.get(id)?.failed?.());

  return {
    toggle(newIsPlaying: boolean) {
      if (isPlaying === newIsPlaying) return;
      isPlaying = newIsPlaying;
      if (isStarted) send({ type: 'toggle', id, isPlaying });
    },
    stop() {
      callbacksById.delete(id);
      if (isStarted) send({ type: 'stop', id });
    },
  };
}

function send(request: AlphaVideoRequest, transfer: Transferable[] = []) {
  if (!worker) {
    worker = new Worker(new URL('../../lib/alphaVideo/alphaVideo.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { type, id } }: MessageEvent<AlphaVideoResponse>) => callbacksById.get(id)?.[type]?.();
    worker.onerror = () => callbacksById.forEach(({ failed }) => failed?.());
  }
  worker.postMessage(request, transfer);
}
