import type { ApiRoundVideoEvent, ApiRoundVideoShape } from '../../api/types';
import type { ActiveVideoRecording, Result, VideoRecorderEngine } from './types';

import { ROUND_VIDEO_RECORDING_SIZE } from '../../config';
import { IS_VIDEO_RECORDED_BY_FRAMES } from '../browser/windowEnvironment';
import { addCutShapes } from '../roundVideo/cutShapes';
import {
  CUT_MARGIN, forEachOutlinePoint, getCutShapeScale, getShapeRadii, getShapeReach, type ShapeRadii,
} from '../roundVideo/shapes';
import { getChangedRadii, type RoundVideoShapeChange } from '../roundVideo/timeline';
import { readVideoTimescale } from '../roundVideo/timescale';
import { createTimekeeper } from '../voiceRecording';
import WaveformAnalyser from '../voiceRecording/waveformAnalyser';
import { createSnapshotRecorder, recordWithMediaRecorder } from './mediaRecorderEngine';
import { recordWithWebCodecs } from './webCodecsEngine';

export type { ActiveVideoRecording, Result } from './types';

const FPS = 30;
const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: 'user',
  width: { ideal: 1080 },
  height: { ideal: 1080 },
  frameRate: { ideal: FPS },
};

const SAMPLE_SIZE = 16;
const MIN_VISIBLE_LUMINANCE = 10;
const MIN_FRAME_CHANGE = 1;
const EXPOSURE_SETTLE_MAX_DELTA = 1;
const EXPOSURE_SETTLE_FRAMES = 4;
const EXPOSURE_SETTLE_TIMEOUT_MS = 1500;
const VISIBLE_FRAME_TIMEOUT_MS = 1500;
const ZOOM_EASING = 0.25;
const CAMERA_CHANGE_MS = 350;
const CAMERA_CHANGE_ZOOM = 0.15;
// Rects of tracks are in tenths of a pixel
const RECT_SCALE = 10;

const PEAK_TAP_BUFFER_SIZE = 2048;
const PLAYBACK_DURATION_TIMEOUT_MS = 2000;

export async function start(
  onTick: (elapsedMs: number) => void,
  onPeak: (peak: number) => void,
  initialShape: ApiRoundVideoShape,
): Promise<ActiveVideoRecording> {
  let previewStream = await navigator.mediaDevices.getUserMedia({
    video: VIDEO_CONSTRAINTS,
    audio: true,
  });

  let isFront = true;
  let isFlipping = false;
  // What the camera itself can't do
  let pictureZoom = 1;
  let shownZoom = 1;
  let shape = initialShape;
  const shapeChanges: RoundVideoShapeChange[] = [{ shape, elapsedMs: 0 }];
  let previousPicture: HTMLCanvasElement | undefined;
  let isCameraChanging = false;
  let cameraChangedAt = 0;
  let rafId: number | undefined;
  let isStopped = false;
  let audioContext: AudioContext | undefined;
  let releaseAudioTap: NoneToVoidFunction | undefined;

  const videoEl = document.createElement('video');
  videoEl.srcObject = previewStream;
  videoEl.muted = true;
  videoEl.playsInline = true;

  const canvas = document.createElement('canvas');
  canvas.width = ROUND_VIDEO_RECORDING_SIZE;
  canvas.height = ROUND_VIDEO_RECORDING_SIZE;
  const ctx = canvas.getContext('2d')!;
  const canvasStream = IS_VIDEO_RECORDED_BY_FRAMES ? undefined : canvas.captureStream(FPS);

  const release = () => {
    isStopped = true;
    if (rafId !== undefined) cancelAnimationFrame(rafId);
    releaseAudioTap?.();
    void audioContext?.close().catch(() => undefined);
    previewStream.getTracks().forEach((track) => track.stop());
    canvasStream?.getTracks().forEach((track) => track.stop());
    videoEl.pause();
    // eslint-disable-next-line no-null/no-null
    videoEl.srcObject = null;
  };

  const analyser = new WaveformAnalyser();
  analyser.onPeak = onPeak;

  let timekeeper: ReturnType<typeof createTimekeeper> | undefined;
  let engine: VideoRecorderEngine | undefined;
  let snapshot: ReturnType<typeof createSnapshotRecorder> | undefined;

  const setupPromise = (async () => {
    await videoEl.play();
    await waitForVisibleFrame(videoEl);
    if (isStopped) return;

    if (!canvasStream) {
      engine = await recordWithWebCodecs(canvas, FPS, Boolean(previewStream.getAudioTracks().length));
      if (isStopped) {
        engine.cancel();
        return;
      }
    }

    timekeeper = createTimekeeper();

    setupAudioTap();
    startDrawing();
    if (!canvasStream) return;

    const canvasVideoTrack = canvasStream.getVideoTracks()[0];
    const audioTrack = previewStream.getAudioTracks()[0];
    engine = recordWithMediaRecorder(canvasVideoTrack, audioTrack);
    snapshot = createSnapshotRecorder(canvasVideoTrack, audioTrack);

    if (isStopped) {
      snapshot?.finish();
      engine.cancel();
    }
  })();
  setupPromise.catch(() => {
    release();
  });

  function setupAudioTap() {
    let tapTrack: MediaStreamTrack | undefined;
    try {
      const micTrack = previewStream.getAudioTracks()[0];
      tapTrack = micTrack?.clone();
      if (!tapTrack) return;

      audioContext = new AudioContext();
      if (audioContext.state === 'suspended') {
        void audioContext.resume().catch(() => undefined);
      }
      const tapSource = audioContext.createMediaStreamSource(new MediaStream([tapTrack]));
      const tap = audioContext.createScriptProcessor(PEAK_TAP_BUFFER_SIZE, 1, 1);
      tap.onaudioprocess = (e) => {
        if (isStopped || timekeeper?.getIsPaused()) return;
        analyser.pushSamples(e.inputBuffer.getChannelData(0));
        engine?.addSound?.(e.inputBuffer, timekeeper!.getElapsedMs());
      };
      tapSource.connect(tap);
      tap.connect(audioContext.destination);
      releaseAudioTap = () => {
        tap.onaudioprocess = undefined as unknown as typeof tap.onaudioprocess;
        try {
          tapSource.disconnect(tap);
        } catch (err) {
          // Already disconnected
        }
        tap.disconnect();
        tapTrack!.stop();
      };
    } catch (err) {
      tapTrack?.stop();
    }
  }

  function drawCamera(target: CanvasRenderingContext2D, offsetX: number, offsetY: number, side: number) {
    target.save();
    if (isFront) {
      target.translate(ROUND_VIDEO_RECORDING_SIZE, 0);
      target.scale(-1, 1);
    }
    target.drawImage(
      videoEl, offsetX, offsetY, side, side, 0, 0, ROUND_VIDEO_RECORDING_SIZE, ROUND_VIDEO_RECORDING_SIZE,
    );
    target.restore();
  }

  function takePicture() {
    const { videoWidth, videoHeight } = videoEl;
    if (!videoWidth || !videoHeight) return undefined;

    const picture = document.createElement('canvas');
    picture.width = ROUND_VIDEO_RECORDING_SIZE;
    picture.height = ROUND_VIDEO_RECORDING_SIZE;
    const side = Math.min(videoWidth, videoHeight) / shownZoom;
    drawCamera(picture.getContext('2d')!, (videoWidth - side) / 2, (videoHeight - side) / 2, side);
    return picture;
  }

  /** The last picture of the other camera comes closer and melts away */
  function drawCameraChange(picture: HTMLCanvasElement) {
    const progress = (performance.now() - cameraChangedAt) / CAMERA_CHANGE_MS;
    if (progress >= 1) {
      previousPicture = undefined;
      return;
    }

    const size = ROUND_VIDEO_RECORDING_SIZE * (1 + CAMERA_CHANGE_ZOOM * progress);
    const offset = (ROUND_VIDEO_RECORDING_SIZE - size) / 2;
    ctx.globalAlpha = 1 - progress;
    ctx.drawImage(picture, offset, offset, size, size);
    ctx.globalAlpha = 1;
  }

  /** The whole width of the camera stays inside the shape, as in the preview */
  function fitPicture(radii: ShapeRadii) {
    const center = ROUND_VIDEO_RECORDING_SIZE / 2;
    const scale = getCutShapeScale(radii) * getShapeReach(radii) * CUT_MARGIN;
    ctx.translate(center, center);
    ctx.scale(scale, scale);
    ctx.translate(-center, -center);
  }

  function cutShape(radii: ShapeRadii) {
    if (shapeChanges.every((change) => change.shape === 'circle')) return;

    const center = ROUND_VIDEO_RECORDING_SIZE / 2;
    ctx.beginPath();
    ctx.rect(0, 0, ROUND_VIDEO_RECORDING_SIZE, ROUND_VIDEO_RECORDING_SIZE);
    let isStarted = false;
    const size = ROUND_VIDEO_RECORDING_SIZE * CUT_MARGIN * getCutShapeScale(radii);
    forEachOutlinePoint(radii, center, center, size, (x, y) => {
      if (isStarted) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
      isStarted = true;
    });
    ctx.closePath();
    ctx.fillStyle = '#000';
    ctx.fill('evenodd');
  }

  async function openCamera(shouldBeFront: boolean) {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { ...VIDEO_CONSTRAINTS, facingMode: shouldBeFront ? 'user' : 'environment' },
    });
    const [track] = stream.getVideoTracks();
    if (isStopped) {
      track.stop();
      return;
    }

    previewStream = new MediaStream([track, ...previewStream.getAudioTracks()]);
    isFront = shouldBeFront;
    pictureZoom = 1;
    shownZoom = 1;
    videoEl.srcObject = previewStream;
    await videoEl.play();
  }

  let lastTickSecond = -1;
  function startDrawing() {
    drawFrame();
  }

  function drawFrame() {
    if (isStopped) return;

    const elapsedMs = timekeeper!.getElapsedMs();

    const sourceWidth = videoEl.videoWidth;
    const sourceHeight = videoEl.videoHeight;
    // The other camera has no frames yet, and the last one stays
    const radii = getChangedRadii(shapeChanges, elapsedMs);
    if (isCameraChanging && previousPicture) {
      ctx.save();
      fitPicture(radii);
      ctx.drawImage(previousPicture, 0, 0);
      ctx.restore();
      cutShape(radii);
    } else if (sourceWidth && sourceHeight && videoEl.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      shownZoom += (pictureZoom - shownZoom) * ZOOM_EASING;
      const side = Math.min(sourceWidth, sourceHeight) / shownZoom;
      const offsetX = (sourceWidth - side) / 2;
      const offsetY = (sourceHeight - side) / 2;

      // The camera frames are recorded MIRRORED, exactly as the selfie preview shows them — so the recipient
      // sees the same picture the sender saw. The whole square is recorded, and the viewer cuts the shape out.
      ctx.save();
      fitPicture(radii);
      drawCamera(ctx, offsetX, offsetY, side);
      if (previousPicture) drawCameraChange(previousPicture);
      ctx.restore();
      cutShape(radii);
    }

    if (!timekeeper!.getIsPaused()) engine?.addFrame?.(elapsedMs);
    const second = Math.floor(elapsedMs / 1000);
    if (second !== lastTickSecond) {
      lastTickSecond = second;
      onTick(elapsedMs);
    }
    rafId = requestAnimationFrame(drawFrame);
  }

  let playbackVideo: HTMLVideoElement | undefined;
  let playbackUrl: string | undefined;
  let playbackPromise: Promise<HTMLVideoElement> | undefined;
  let playbackGeneration = 0;

  const destroyPlayback = () => {
    playbackGeneration++;
    playbackVideo?.pause();
    playbackVideo?.remove();
    if (playbackUrl) URL.revokeObjectURL(playbackUrl);
    playbackVideo = undefined;
    playbackUrl = undefined;
    playbackPromise = undefined;
  };

  const createPlaybackVideo = async () => {
    const generation = playbackGeneration;
    const el = document.createElement('video');
    el.playsInline = true;
    const url = URL.createObjectURL(snapshot!.getBlob());
    el.src = url;
    try {
      await resolveMediaDuration(el);
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
    if (generation !== playbackGeneration) {
      URL.revokeObjectURL(url);
      throw new Error('Recording playback is stale');
    }
    playbackUrl = url;
    playbackVideo = el;
    return el;
  };

  const getPlaybackMedia = () => {
    if (!playbackPromise) {
      if (!snapshot) {
        return Promise.reject(new Error('Recording playback is unavailable'));
      }
      const promise = createPlaybackVideo();
      playbackPromise = promise;
      promise.catch(() => {
        if (playbackPromise === promise) {
          playbackPromise = undefined;
        }
      });
    }
    return playbackPromise;
  };

  let stopPromise: Promise<Result> | undefined;

  return {
    previewStream,
    stop: () => {
      if (stopPromise) {
        return stopPromise;
      }

      stopPromise = (async () => {
        try {
          await setupPromise;
        } catch (err) {
          release();
          throw err;
        }
        if (!engine || !timekeeper) {
          release();
          throw new Error('Video recording was cancelled before it started');
        }

        if (!timekeeper.getIsPaused()) timekeeper.pause();
        const durationMs = timekeeper.getElapsedMs();
        isStopped = true;
        if (rafId !== undefined) cancelAnimationFrame(rafId);
        snapshot?.finish();
        try {
          const blob = await engine.finalize();
          const hasShapes = shapeChanges.some((change) => change.shape !== 'circle');
          return {
            blob: hasShapes ? addCutShapes(blob, shapeChanges) : blob,
            roundEvents: await buildRoundEvents(blob, shapeChanges),
            duration: Math.round(durationMs / 1000),
            durationMs,
            width: ROUND_VIDEO_RECORDING_SIZE,
            height: ROUND_VIDEO_RECORDING_SIZE,
          };
        } finally {
          release();
        }
      })();

      return stopPromise;
    },
    cancel: () => {
      if (isStopped || stopPromise) return;
      isStopped = true;
      destroyPlayback();
      snapshot?.finish();
      engine?.cancel();
      release();
    },
    pause: async () => {
      if (isStopped || !timekeeper || timekeeper.getIsPaused()) return;
      timekeeper.pause();
      engine?.pause();
      await snapshot?.flushAndPause();
    },
    resume: () => {
      if (isStopped || !timekeeper?.getIsPaused()) return;
      destroyPlayback();
      timekeeper.resume();
      engine?.resume();
      snapshot?.resume();
    },
    whenReady: setupPromise,
    getElapsedMs: () => timekeeper?.getElapsedMs() ?? 0,
    getProfilePeaks: () => analyser.getCurrentPeaks(),
    get getPlaybackMedia() {
      return snapshot ? getPlaybackMedia : undefined;
    },
    getPlaybackEl: () => playbackVideo,
    destroyPlayback,
    setShape: (newShape) => {
      if (isStopped || newShape === shape) return;
      shape = newShape;
      shapeChanges.push({ shape, elapsedMs: timekeeper?.getElapsedMs() ?? 0 });
    },
    setZoom: async (zoom) => {
      const track = previewStream.getVideoTracks()[0];
      const range = (track?.getCapabilities?.() as { zoom?: { min: number; max: number } } | undefined)?.zoom;
      let cameraZoom = range ? Math.min(Math.max(zoom, range.min), range.max) : 1;
      if (range) {
        try {
          await track.applyConstraints({ advanced: [{ zoom: cameraZoom } as MediaTrackConstraintSet] });
        } catch (err) {
          cameraZoom = 1;
        }
      }

      const newPictureZoom = Math.max(zoom / cameraZoom, 1);
      if (track === previewStream.getVideoTracks()[0]) pictureZoom = newPictureZoom;
      return newPictureZoom;
    },
    setTorch: (isOn) => {
      const track = previewStream.getVideoTracks()[0];
      track?.applyConstraints({ advanced: [{ torch: isOn } as MediaTrackConstraintSet] }).catch(() => undefined);
    },
    getCamera: async () => {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const capabilities = previewStream.getVideoTracks()[0]?.getCapabilities?.() as { torch?: boolean } | undefined;
      return {
        isFront,
        canFlip: devices.filter(({ kind }) => kind === 'videoinput').length > 1,
        hasTorch: Boolean(capabilities?.torch),
      };
    },
    flipCamera: async () => {
      if (isStopped || isFlipping) return undefined;
      isFlipping = true;

      const wasFront = isFront;
      previousPicture = takePicture();
      isCameraChanging = true;
      // Phones don't give the other camera while this one is taken
      previewStream.getVideoTracks().forEach((track) => track.stop());
      try {
        await openCamera(!wasFront);
      } catch (err) {
        await openCamera(wasFront);
      } finally {
        isCameraChanging = false;
        cameraChangedAt = performance.now();
        isFlipping = false;
      }
      return isStopped ? undefined : previewStream;
    },
  };
}

async function buildRoundEvents(
  blob: Blob, shapeChanges: RoundVideoShapeChange[],
): Promise<ApiRoundVideoEvent[] | undefined> {
  if (shapeChanges.every(({ shape }) => shape === 'circle')) return undefined;

  const timescale = shapeChanges.some(({ elapsedMs }) => elapsedMs > 0)
    ? readVideoTimescale(await blob.arrayBuffer()) : undefined;
  const events: ApiRoundVideoEvent[] = [];
  shapeChanges.filter(({ elapsedMs }) => !elapsedMs || timescale).forEach(({ shape, elapsedMs }) => {
    const pts = Math.round(elapsedMs / 1000 * (timescale || 0));
    const isInstant = !elapsedMs || undefined;
    const side = Math.round(ROUND_VIDEO_RECORDING_SIZE * RECT_SCALE * getCutShapeScale(getShapeRadii(shape)));
    const offset = Math.round((ROUND_VIDEO_RECORDING_SIZE * RECT_SCALE - side) / 2);
    events.push({
      // The part of the picture that the cut shape takes, for apps that cut it once more
      type: 'tracks',
      primary: {
        x: offset, y: offset, width: side, height: side,
      },
      pts,
      isInstant,
    }, {
      type: 'shape', shape, pts, isInstant,
    });
  });
  return events;
}

async function resolveMediaDuration(media: HTMLVideoElement) {
  await new Promise<void>((resolve, reject) => {
    media.onloadedmetadata = () => resolve();
    media.onerror = () => reject(new Error('Failed to load recording snapshot'));
  });

  if (Number.isFinite(media.duration)) return;

  await new Promise<void>((resolve) => {
    const timeoutId = setTimeout(() => finish(), PLAYBACK_DURATION_TIMEOUT_MS);
    function finish() {
      clearTimeout(timeoutId);
      media.removeEventListener('durationchange', handleDurationChange);
      media.currentTime = 0;
      resolve();
    }
    function handleDurationChange() {
      if (Number.isFinite(media.duration)) {
        finish();
      }
    }
    media.addEventListener('durationchange', handleDurationChange);
    media.currentTime = Number.MAX_SAFE_INTEGER;
  });
}

async function waitForVisibleFrame(videoEl: HTMLVideoElement) {
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = SAMPLE_SIZE;
  sampleCanvas.height = SAMPLE_SIZE;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!sampleCtx) return;

  const liveDeadline = Date.now() + VISIBLE_FRAME_TIMEOUT_MS;
  const sampledValuesCount = SAMPLE_SIZE * SAMPLE_SIZE * 3;
  let previousData: Uint8ClampedArray | undefined;
  let previousMean: number | undefined;
  let settleDeadline: number | undefined;
  let isLive = false;
  let settledFrames = 0;

  await new Promise<void>((resolve) => {
    const check = () => {
      // The warm-up (black frames) and the exposure ramp each get their own budget — a shared one would run
      // out during the ramp on a cold camera start and bake the brightness pumping into the clip
      const now = Date.now();
      if (isLive ? now >= settleDeadline! : now >= liveDeadline) {
        resolve();
        return;
      }

      if (videoEl.videoWidth) {
        sampleCtx.drawImage(videoEl, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
        const { data } = sampleCtx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
        let sum = 0;
        let changeSum = 0;
        for (let i = 0; i < data.length; i += 4) {
          sum += data[i] + data[i + 1] + data[i + 2];
          if (previousData) {
            changeSum += Math.abs(data[i] - previousData[i])
              + Math.abs(data[i + 1] - previousData[i + 1])
              + Math.abs(data[i + 2] - previousData[i + 2]);
          }
        }

        const mean = sum / sampledValuesCount;
        const isBrightEnough = mean > MIN_VISIBLE_LUMINANCE;
        const hasChanged = previousData && changeSum / sampledValuesCount > MIN_FRAME_CHANGE;
        if (!isLive && (isBrightEnough || hasChanged)) {
          isLive = true;
          settleDeadline = Date.now() + EXPOSURE_SETTLE_TIMEOUT_MS;
        }

        if (isLive && previousMean !== undefined) {
          if (Math.abs(mean - previousMean) < EXPOSURE_SETTLE_MAX_DELTA) {
            settledFrames++;
            if (settledFrames >= EXPOSURE_SETTLE_FRAMES) {
              resolve();
              return;
            }
          } else {
            settledFrames = 0;
          }
        }

        previousMean = mean;
        previousData = data;
      }

      requestAnimationFrame(check);
    };
    check();
  });
}
