import type { ApiRoundVideoEvent, ApiRoundVideoShape } from '../../api/types';

export type RoundVideoCamera = {
  isFront: boolean;
  canFlip: boolean;
  hasTorch: boolean;
};

export type FlippedCamera = {
  stream: MediaStream;
  windowPicture?: HTMLCanvasElement;
};

export type Result = {
  blob: Blob;
  duration: number;
  durationMs: number;
  width: number;
  height: number;
  // Only for other shapes than the circle
  roundEvents?: ApiRoundVideoEvent[];
};

export type ActiveVideoRecording = {
  previewStream: MediaStream;
  stop: () => Promise<Result>;
  cancel: () => void;
  pause: () => Promise<void>;
  resume: () => void;
  whenReady: Promise<void>;
  getElapsedMs: () => number;
  getProfilePeaks: () => number[];
  getPlaybackMedia?: () => Promise<HTMLVideoElement>;
  getPlaybackEl: () => HTMLVideoElement | undefined;
  destroyPlayback: () => void;
  setShape: (shape: ApiRoundVideoShape) => void;
  setTorch: (isOn: boolean) => void;
  getCamera: () => Promise<RoundVideoCamera>;
  // With a window the last frame of the camera stays in it. Browsers of phones don't run two cameras at once.
  flipCamera: (withWindow?: boolean) => Promise<FlippedCamera | undefined>;
  hideWindow: () => void;
};

export type VideoRecorderEngine = {
  finalize: () => Promise<Blob>;
  cancel: () => void;
  pause: () => void;
  resume: () => void;
  addFrame?: (elapsedMs: number) => void;
  addSound?: (buffer: AudioBuffer, elapsedMs: number) => void;
};

export type SnapshotRecorder = {
  flushAndPause: () => Promise<void>;
  resume: () => void;
  finish: () => void;
  getBlob: () => Blob;
};
