import type { ElementRef } from '../../../lib/teact/teact';
import {
  memo, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';

import type { ApiRoundVideoShape } from '../../../api/types';
import type { RoundVideoCamera } from '../../../util/videoRecording/types';

import { MAX_ROUND_VIDEO_RECORDING_DURATION } from '../../../config';
import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import buildClassName from '../../../util/buildClassName';
import {
  getShapeArcPath, getShapeClipPath, getShapePath, getShapeRadii, getShapeReach, MAX_SHAPE_REACH,
} from '../../../util/roundVideo/shapes';
import safePlay from '../../../util/safePlay';

import useTimeout from '../../../hooks/schedulers/useTimeout';
import useLastCallback from '../../../hooks/useLastCallback';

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
  isDual?: boolean;
  windowPicture?: HTMLCanvasElement;
  onFlip: NoneToVoidFunction;
  onDualToggle: NoneToVoidFunction;
  onLightToggle: NoneToVoidFunction;
  onPause: NoneToVoidFunction;
};

const SIZE = 280;
const FULL_SIZE = SIZE * MAX_SHAPE_REACH;
const CENTER = FULL_SIZE / 2;
// The other camera needs a moment to sharpen
const FLIP_END_DELAY_MS = 350;
const FLIP_LIMIT_MS = 3000;
const POSTER_CAPTURE_LEAD_MS = 2000;
const POSTER_CAPTURE_PROGRESS = MAX_ROUND_VIDEO_RECORDING_DURATION > POSTER_CAPTURE_LEAD_MS
  ? (MAX_ROUND_VIDEO_RECORDING_DURATION - POSTER_CAPTURE_LEAD_MS) / MAX_ROUND_VIDEO_RECORDING_DURATION
  : 0.5;

const RoundVideoRecorder = ({
  ref, previewStream, isReady, isPaused, isFrozen, shape, camera, isLightOn, getProgress, getPlaybackEl,
  isDual, windowPicture, onShapeChange, onFlip, onDualToggle, onLightToggle, onPause,
}: OwnProps) => {
  const videoRef = useRef<HTMLVideoElement>();
  const posterRef = useRef<HTMLCanvasElement>();
  const arcRef = useRef<SVGPathElement>();
  const windowRef = useRef<HTMLCanvasElement>();
  const playbackLayerRef = useRef<HTMLDivElement>();
  const appendedPlaybackElRef = useRef<HTMLVideoElement>();
  const hasPosterRef = useRef(false);
  const lastDashOffsetRef = useRef<number>();
  const [flipTimeout, setFlipTimeout] = useState<number | undefined>();

  useTimeout(() => setFlipTimeout(undefined), flipTimeout);
  const handleFlip = useLastCallback(() => {
    setFlipTimeout(FLIP_LIMIT_MS);
    onFlip();
  });
  const handleDualToggle = useLastCallback(() => {
    if (!isDual) setFlipTimeout(FLIP_LIMIT_MS);
    onDualToggle();
  });

  useLayoutEffect(() => {
    const canvas = windowRef.current;
    if (!canvas || !windowPicture) return;

    canvas.width = windowPicture.width;
    canvas.height = windowPicture.height;
    canvas.getContext('2d')!.drawImage(windowPicture, 0, 0);
  }, [windowPicture]);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !previewStream) return undefined;

    hasPosterRef.current = false;
    setFlipTimeout((current) => current && FLIP_END_DELAY_MS);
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

      const arc = arcRef.current;
      if (arc) {
        const offset = 1 - progress;
        if (offset !== lastDashOffsetRef.current) {
          lastDashOffsetRef.current = offset;
          requestMutation(() => {
            arc.style.strokeDashoffset = String(offset);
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
  const outlinePath = useMemo(() => getShapePath(shape, CENTER, SIZE), [shape]);
  const arcPath = useMemo(() => getShapeArcPath(shape, CENTER, SIZE), [shape]);
  const pictureScale = getShapeReach(getShapeRadii(shape)) / MAX_SHAPE_REACH;
  const isMirrored = camera?.isFront !== false;

  return (
    <Portal>
      <div>
        <div
          ref={ref}
          className={buildClassName(styles.root, !isReady && styles.preparing)}
        >
          <div
            className={buildClassName(styles.shaped, flipTimeout && styles.flipping)}
            style={`clip-path: ${clipPath}; --_picture-scale: ${pictureScale}`}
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
          </div>
          {windowPicture && !isPaused && !isFrozen && <canvas ref={windowRef} className={styles.window} />}
          <svg className={styles.lines} viewBox={`0 0 ${FULL_SIZE} ${FULL_SIZE}`}>
            <defs>
              <linearGradient id="round-recorder-outline" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#fff" stop-opacity="0.7" />
                <stop offset="0.5" stop-color="#fff" stop-opacity="0.15" />
                <stop offset="1" stop-color="#fff" stop-opacity="0.45" />
              </linearGradient>
            </defs>
            <path key={shape} d={outlinePath} className={styles.outline} stroke="url(#round-recorder-outline)" />
            <path d={arcPath} className={styles.arcTrack} />
            <path
              ref={arcRef}
              d={arcPath}
              pathLength={1}
              className={styles.arc}
              stroke-dasharray="1 2"
              stroke-dashoffset={1}
            />
          </svg>
        </div>
        <RoundVideoControls
          isShown={isReady && !isPaused && !isFrozen}
          shape={shape}
          camera={camera}
          isLightOn={isLightOn}
          onShapeChange={onShapeChange}
          isDual={isDual}
          onFlip={handleFlip}
          onDualToggle={handleDualToggle}
          onLightToggle={onLightToggle}
          onPause={onPause}
        />
      </div>
    </Portal>
  );
};

export default memo(RoundVideoRecorder);
