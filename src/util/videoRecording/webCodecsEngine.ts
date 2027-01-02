import type { VideoRecorderEngine } from './types';

import { ROUND_AUDIO_BITRATE, ROUND_VIDEO_BITRATE } from '../../config';

const KEY_FRAME_INTERVAL = 2;
// A frame that comes a little early is still the next one
const MIN_FRAME_SHARE = 0.9;
const MIME_TYPE = 'video/mp4';

/** For WebKit, where a recorded stream of a canvas has broken frames. The caller gives every frame and sound itself */
export async function recordWithWebCodecs(
  canvas: HTMLCanvasElement, fps: number, hasAudio: boolean,
): Promise<Required<VideoRecorderEngine>> {
  const {
    AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality,
  } = await import('mediabunny');

  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const videoSource = new CanvasSource(canvas, {
    codec: 'avc',
    quality: new Quality({ bitrate: ROUND_VIDEO_BITRATE }),
    keyFrameInterval: KEY_FRAME_INTERVAL,
  });
  output.addVideoTrack(videoSource, { frameRate: fps });

  const audioSource = hasAudio
    ? new AudioBufferSource({ codec: 'aac', quality: new Quality({ bitrate: ROUND_AUDIO_BITRATE }) })
    : undefined;
  if (audioSource) output.addAudioTrack(audioSource);

  await output.start();

  const frameDuration = 1 / fps;
  let lastFrameTime: number | undefined;
  let pendingFrame: Promise<void> | undefined;
  let pendingSound: Promise<void> | undefined;
  let hasSound = false;
  let error: unknown;

  const handleError = (err: unknown) => {
    error ??= err;
  };

  return {
    addFrame: (elapsedMs: number) => {
      // Without a frame at the very start the video blinks every time it repeats
      const time = lastFrameTime === undefined ? 0 : elapsedMs / 1000;
      const isEarly = lastFrameTime !== undefined && time - lastFrameTime < frameDuration * MIN_FRAME_SHARE;
      if (pendingFrame || isEarly || error) return;

      lastFrameTime = time;
      pendingFrame = videoSource.add(time, frameDuration).catch(handleError).then(() => {
        pendingFrame = undefined;
      });
    },
    addSound: (buffer: AudioBuffer, elapsedMs: number) => {
      if (!audioSource || error) return;

      if (!hasSound) {
        hasSound = true;
        const delay = Math.round((elapsedMs / 1000 - buffer.duration) * buffer.sampleRate);
        if (delay > 0) audioSource.add(buildBuffer(delay, buffer.sampleRate)).catch(handleError);
      }

      // The browser fills the same buffer again
      const copy = buildBuffer(buffer.length, buffer.sampleRate);
      copy.copyToChannel(buffer.getChannelData(0), 0);
      pendingSound = audioSource.add(copy).catch(handleError);
    },
    finalize: async () => {
      await Promise.all([pendingFrame, pendingSound]);
      if (error) {
        await output.cancel();
        throw error;
      }

      await output.finalize();
      return new Blob([target.buffer!], { type: MIME_TYPE });
    },
    cancel: () => {
      void output.cancel();
    },
    pause: () => undefined,
    resume: () => undefined,
  };
}

function buildBuffer(length: number, sampleRate: number) {
  return new AudioBuffer({ length, sampleRate, numberOfChannels: 1 });
}
