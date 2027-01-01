import type { ElementRef } from '../../../lib/teact/teact';
import { memo, useEffect, useMemo, useRef } from '../../../lib/teact/teact';

import type { ApiRoundVideoShape } from '../../../api/types';
import type { RoundVideoCamera } from '../../../util/videoRecording/types';

import { MAX_ROUND_VIDEO_RECORDING_DURATION } from '../../../config';
import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import buildClassName from '../../../util/buildClassName';
import { getShapeClipPath, getShapePath } from '../../../util/roundVideo/shapes';
import safePlay from '../../../util/safePlay';

import Skeleton from '../../ui/placeholder/Skeleton';
import Portal from '../../ui/Portal';
import RoundVideoControls from './RoundVideoControls';

import styles from './RoundVideoRecorder.module.scss';

type OwnProps = {
  ref?: ElementRef<HTMLDivElement>;
  previewStream?: MediaStream;
  isReady?: boolean;
  isPaused?: boolean;
  isFrozen?: boolean;
  shape: ApiRoundVideoShape;
  camera?: RoundVideoCamera;
  isLightOn?: boolean;
  getProgress: () => number;
  getPlaybackEl?: () => HTMLVideoElement | undefined;
  onShapeChange: (shape: ApiRoundVideoShape) => void;
  onFlip: NoneToVoidFunction;
  onLightToggle: NoneToVoidFunction;
};

const SIZE = 240;
const STROKE_WIDTH = 2.5;
const PROGRESS_MARGIN = 2;
const CENTER = SIZE / 2;
const RADIUS = CENTER - STROKE_WIDTH - PROGRESS_MARGIN;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const POSTER_CAPTURE_LEAD_MS = 2000;
const POSTER_CAPTURE_PROGRESS = MAX_ROUND_VIDEO_RECORDING_DURATION > POSTER_CAPTURE_LEAD_MS
  ? (MAX_ROUND_VIDEO_RECORDING_DURATION - POSTER_CAPTURE_LEAD_MS) / MAX_ROUND_VIDEO_RECORDING_DURATION
  : 0.5;

const RoundVideoRecorder = ({
  ref, previewStream, isReady, isPaused, isFrozen, shape, camera, isLightOn, getProgress, getPlaybackEl,
  onShapeChange, onFlip, onLightToggle,
}: OwnProps) => {
  const videoRef = useRef<HTMLVideoElement>();
  const posterRef = useRef<HTMLCanvasElement>();
  const ringRef = useRef<SVGPathElement>();
  const playbackLayerRef = useRef<HTMLDivElement>();
  const appendedPlaybackElRef = useRef<HTMLVideoElement>();
  const hasPosterRef = useRef(false);
  const lastDashOffsetRef = useRef<number>();

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !previewStream) return undefined;

    hasPosterRef.current = false;
    videoEl.srcObject = previewStream;
    videoEl.muted = true;
    videoEl.playsInline = true;
    safePlay(videoEl);

    return () => {
      videoEl.pause();
      // eslint-disable-next-line no-null/no-null
      videoEl.srcObject = null;
    };
  }, [previewStream]);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || isFrozen) return;

    if (isPaused) {
      videoEl.pause();
    } else {
      safePlay(videoEl);
    }
  }, [isPaused, isFrozen]);

  useEffect(() => {
    let rafId: number | undefined;

    const updateProgress = () => {
      const progress = getProgress();

      if (!hasPosterRef.current && progress >= POSTER_CAPTURE_PROGRESS) {
        const videoEl = videoRef.current;
        const posterEl = posterRef.current;
        if (videoEl && posterEl && videoEl.videoWidth) {
          const side = Math.min(videoEl.videoWidth, videoEl.videoHeight);
          const offsetX = (videoEl.videoWidth - side) / 2;
          const offsetY = (videoEl.videoHeight - side) / 2;
          posterEl.width = side;
          posterEl.height = side;
          posterEl.getContext('2d')?.drawImage(videoEl, offsetX, offsetY, side, side, 0, 0, side, side);
          hasPosterRef.current = true;
        }
      }

      const playbackEl = getPlaybackEl?.();
      if (playbackEl !== appendedPlaybackElRef.current) {
        const previousEl = appendedPlaybackElRef.current;
        appendedPlaybackElRef.current = playbackEl;
        requestMutation(() => {
          previousEl?.remove();
          if (playbackEl && playbackLayerRef.current) {
            playbackEl.classList.add(styles.playbackVideo);
            playbackLayerRef.current.appendChild(playbackEl);
          }
        });
      }

      const ring = ringRef.current;
      if (ring) {
        const offset = CIRCUMFERENCE * (1 - progress);
        if (offset !== lastDashOffsetRef.current) {
          lastDashOffsetRef.current = offset;
          requestMutation(() => {
            ring.style.strokeDashoffset = String(offset);
          });
        }
      }

      rafId = requestAnimationFrame(updateProgress);
    };

    updateProgress();

    return () => {
      if (rafId !== undefined) cancelAnimationFrame(rafId);
      appendedPlaybackElRef.current?.remove();
      appendedPlaybackElRef.current = undefined;
    };
  }, [getProgress, getPlaybackEl]);

  const clipPath = useMemo(() => getShapeClipPath(shape), [shape]);
  const ringPath = useMemo(() => getShapePath(shape, CENTER, RADIUS * 2), [shape]);
  const isMirrored = camera?.isFront !== false;

  return (
    <Portal>
      <div>
        <div
          ref={ref}
          className={buildClassName(styles.root, !isReady && styles.preparing)}
          style={`clip-path: ${clipPath}`}
        >
          <canvas
            ref={posterRef}
            className={buildClassName(styles.video, isMirrored && styles.mirrored, !isFrozen && styles.hidden)}
          />
          <video
            ref={videoRef}
            className={buildClassName(styles.video, isMirrored && styles.mirrored, isFrozen && styles.hidden)}
          />
          <div ref={playbackLayerRef} className={styles.playbackLayer} />
          <div className={buildClassName(styles.waitingMask, isReady && styles.waitingMaskHidden)}>
            <Skeleton variant="round" animation="wave" className={styles.waitingSkeleton} />
          </div>
          <svg className={styles.progress} viewBox={`0 0 ${SIZE} ${SIZE}`}>
            <path
              ref={ringRef}
              d={ringPath}
              pathLength={CIRCUMFERENCE}
              className={styles.progressCircle}
              stroke-width={STROKE_WIDTH}
              stroke-dasharray={CIRCUMFERENCE}
              stroke-dashoffset={CIRCUMFERENCE}
            />
          </svg>
        </div>
        <RoundVideoControls
          isShown={isReady && !isPaused && !isFrozen}
          shape={shape}
          camera={camera}
          isLightOn={isLightOn}
          onShapeChange={onShapeChange}
          onFlip={onFlip}
          onLightToggle={onLightToggle}
        />
      </div>
    </Portal>
  );
};

export default memo(RoundVideoRecorder);
