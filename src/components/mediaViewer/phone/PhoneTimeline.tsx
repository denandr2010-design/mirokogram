import type { ElementRef } from '../../../lib/teact/teact';
import { memo, useEffect, useMemo, useRef, useState } from '../../../lib/teact/teact';

import type { StoryboardInfo } from '../../../api/types';
import type { PhonePlayback } from './usePhonePlayback';
import { ApiMediaFormat } from '../../../api/types';

import { getDocumentMediaHash } from '../../../global/helpers';
import buildClassName from '../../../util/buildClassName';
import buildStyle from '../../../util/buildStyle';
import { formatMediaDuration } from '../../../util/dates/duration';
import { clamp } from '../../../util/math';
import StoryboardParser from '../../../util/media/StoryboardParser';

import useLastCallback from '../../../hooks/useLastCallback';
import useMedia from '../../../hooks/useMedia';

import styles from './PhoneVideoPlayer.module.scss';

type OwnProps = {
  videoRef: ElementRef<HTMLVideoElement>;
  duration: number;
  storyboardInfo?: StoryboardInfo;
  isPlaying: boolean;
  isShown: boolean;
  isRotated: boolean;
  playback: Pick<PhonePlayback, 'startScrubbing' | 'scrub' | 'stopScrubbing'>;
  onScrubbingChange: (isScrubbing: boolean) => void;
};

const TICKS = 'timeupdate progress seeking seeked loadedmetadata'.split(' ');
const BUBBLE_MARGIN = 28;

const PhoneTimeline = ({
  videoRef, duration, storyboardInfo, isPlaying, isShown, isRotated, playback, onScrubbingChange,
}: OwnProps) => {
  const trackRef = useRef<HTMLDivElement>();
  const playedRef = useRef<HTMLDivElement>();
  const bufferedRef = useRef<HTMLDivElement>();
  const passedRef = useRef<HTMLSpanElement>();
  const leftRef = useRef<HTMLSpanElement>();
  const scrubTimeRef = useRef<number>();
  const [scrub, setScrub] = useState<{ time: number; offset: number; width: number } | undefined>();
  const isScrubbing = Boolean(scrub);

  const storyboardUrl = useMedia(
    storyboardInfo && getDocumentMediaHash(storyboardInfo.storyboardFile, 'full'), !isShown,
  );
  const storyboardMap = useMedia(
    storyboardInfo && getDocumentMediaHash(storyboardInfo.storyboardMapFile, 'full'), !isShown, ApiMediaFormat.Text,
  );
  const storyboard = useMemo(() => {
    try {
      return storyboardMap ? new StoryboardParser(storyboardMap) : undefined;
    } catch {
      return undefined;
    }
  }, [storyboardMap]);

  const update = useLastCallback(() => {
    const video = videoRef.current;
    if (!video || !trackRef.current) return;

    const time = scrubTimeRef.current ?? video.currentTime;
    playedRef.current!.style.transform = `scaleX(${duration ? clamp(time / duration, 0, 1) : 0})`;
    setText(passedRef.current!, formatMediaDuration(Math.floor(time)));
    setText(leftRef.current!, `-${formatMediaDuration(Math.max(0, Math.ceil(duration - time)))}`);

    let end = 0;
    for (let i = 0; i < video.buffered.length; i++) {
      if (video.buffered.start(i) <= time + 1) end = Math.max(end, video.buffered.end(i));
    }
    bufferedRef.current!.style.transform = `scaleX(${duration ? clamp(end / duration, 0, 1) : 0})`;
  });

  // The line moves every frame only while someone may see it
  useEffect(() => {
    if (!isShown) return undefined;
    const video = videoRef.current!;
    update();
    TICKS.forEach((name) => video.addEventListener(name, update));

    let frame: number | undefined;
    const tick = () => {
      update();
      frame = requestAnimationFrame(tick);
    };
    if (isPlaying) frame = requestAnimationFrame(tick);

    return () => {
      TICKS.forEach((name) => video.removeEventListener(name, update));
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [duration, isPlaying, isShown, videoRef]);

  const handleMove = useLastCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubTimeRef.current === undefined) return;
    const rect = trackRef.current!.getBoundingClientRect();
    const share = clamp(
      isRotated ? (e.clientY - rect.top) / rect.height : (e.clientX - rect.left) / rect.width, 0, 1,
    );
    const width = isRotated ? rect.height : rect.width;
    const time = share * duration;
    scrubTimeRef.current = time;
    setScrub({ time, offset: share * width, width });
    playback.scrub(time);
    update();
  });

  const handleStart = useLastCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!duration) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubTimeRef.current = 0;
    playback.startScrubbing();
    onScrubbingChange(true);
    handleMove(e);
  });

  const stop = useLastCallback((isCanceled?: boolean) => {
    const time = scrubTimeRef.current;
    if (time === undefined) return;
    scrubTimeRef.current = undefined;
    setScrub(undefined);
    playback.stopScrubbing(isCanceled ? undefined : time);
    onScrubbingChange(false);
  });

  const frame = scrub && storyboard?.getNearestPreview(scrub.time);
  const bubbleHalf = frame ? storyboardInfo!.frameSize.width / 2 : BUBBLE_MARGIN;

  return (
    <div className={styles.timeline}>
      <span ref={passedRef} className={styles.time} />
      <div
        className={buildClassName(styles.seeker, isScrubbing && styles.scrubbing)}
        role="slider"
        aria-label="Перемотка"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        onPointerDown={handleStart}
        onPointerMove={handleMove}
        onPointerUp={() => stop()}
        onPointerCancel={() => stop(true)}
      >
        <div ref={trackRef} className={styles.track}>
          <div ref={bufferedRef} className={styles.buffered} />
          <div ref={playedRef} className={styles.played} />
        </div>
        {scrub && (
          <div
            className={styles.bubble}
            style={`left: ${clamp(scrub.offset, bubbleHalf, scrub.width - bubbleHalf)}px`}
          >
            {frame && (
              <div
                className={styles.frame}
                style={buildStyle(
                  `width: ${storyboardInfo!.frameSize.width}px; height: ${storyboardInfo!.frameSize.height}px`,
                  `background-image: url(${storyboardUrl})`,
                  `background-position: ${-frame.left}px ${-frame.top}px`,
                )}
              />
            )}
            <span>{formatMediaDuration(Math.floor(scrub.time))}</span>
          </div>
        )}
      </div>
      <span ref={leftRef} className={buildClassName(styles.time, styles.timeLeft)} />
    </div>
  );
};

function setText(element: HTMLElement, text: string) {
  if (element.textContent !== text) element.textContent = text;
}

export default memo(PhoneTimeline);
