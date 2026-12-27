import type { ElementRef } from '../../../lib/teact/teact';
import { useEffect, useRef, useState } from '../../../lib/teact/teact';

import { clamp } from '../../../util/math';

import useUnsupportedMedia from '../../../hooks/media/useUnsupportedMedia';
import useCurrentTimeSignal from '../../../hooks/useCurrentTimeSignal';
import useLastCallback from '../../../hooks/useLastCallback';

// What the video really does is told by its events, and what the user wants from it is kept apart. So the video goes on
// by itself after loading, seeking or a lost connection

const NETWORK_ERROR = 2;
const MAX_RETRIES = 4;
const RETRY_DELAY = 1000;
const STALL_CHECK_INTERVAL = 2000;
// A part of the video may take that long on a slow connection
const STALL_TIMEOUT = 40000;
const END_THRESHOLD = 0.3;

export type PhonePlayback = ReturnType<typeof usePhonePlayback>;

export default function usePhonePlayback({
  videoRef, url, isActive, isMuted, isSilent, playbackRate, timestamp, knownDuration,
}: {
  videoRef: ElementRef<HTMLVideoElement>;
  url?: string;
  isActive: boolean;
  isMuted: boolean;
  isSilent?: boolean;
  playbackRate: number;
  timestamp?: number;
  knownDuration: number;
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isWaiting, setIsWaiting] = useState(true);
  const [isSoundBlocked, setIsSoundBlocked] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [duration, setDuration] = useState(knownDuration);
  const [, setCurrentTime] = useCurrentTimeSignal();
  const isUnsupported = useUnsupportedMedia(videoRef, undefined, !url);

  const isWantedRef = useRef(true);
  const isScrubbingRef = useRef(false);
  const lastTimeRef = useRef(0);
  const retriesRef = useRef(0);
  const retryTimerRef = useRef<number>();

  const play = useLastCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    isWantedRef.current = true;
    video.play().catch((err: Error) => {
      // Any other error is told by the events
      if (err.name !== 'NotAllowedError') return;
      if (video.muted) {
        isWantedRef.current = false;
        setIsPlaying(false);
        return;
      }

      // Sound needs a touch of its own, so the video starts without it
      setIsSoundBlocked(true);
      video.muted = true;
      play();
    });
  });

  const pause = useLastCallback(() => {
    isWantedRef.current = false;
    videoRef.current?.pause();
  });

  const allowSound = useLastCallback(() => {
    setIsSoundBlocked(false);
    videoRef.current!.muted = Boolean(isSilent || isMuted);
  });

  const toggle = useLastCallback(() => {
    if (!videoRef.current!.paused) {
      pause();
      return;
    }

    if (isSoundBlocked) allowSound();
    play();
  });

  const seek = useLastCallback((time: number) => {
    const video = videoRef.current!;
    const newTime = clamp(time, 0, Math.max(0, duration - END_THRESHOLD));
    lastTimeRef.current = newTime;
    setCurrentTime(newTime);
    if (video.readyState) video.currentTime = newTime;
  });

  const reload = useLastCallback(() => {
    const video = videoRef.current;
    if (!video?.src) return;

    setHasFailed(false);
    setIsWaiting(true);
    video.load();
    if (isWantedRef.current && isActive) play();
  });

  const retry = useLastCallback(() => {
    retriesRef.current = 0;
    isWantedRef.current = true;
    reload();
  });

  const handleFailure = useLastCallback(() => {
    window.clearTimeout(retryTimerRef.current);
    if (retriesRef.current >= MAX_RETRIES) {
      setHasFailed(true);
      setIsWaiting(false);
      return;
    }

    setIsWaiting(true);
    retryTimerRef.current = window.setTimeout(reload, RETRY_DELAY * 2 ** retriesRef.current);
    retriesRef.current++;
  });

  const startScrubbing = useLastCallback(() => {
    isScrubbingRef.current = true;
    videoRef.current!.pause();
  });

  // Only what is already loaded is shown under the finger, the rest would have to be asked from the server
  const scrub = useLastCallback((time: number) => {
    const video = videoRef.current!;
    if (!video.seeking && getIsBuffered(video, time)) video.currentTime = time;
  });

  const stopScrubbing = useLastCallback((time?: number) => {
    isScrubbingRef.current = false;
    seek(time ?? lastTimeRef.current);
    if (isWantedRef.current) play();
  });

  const handleLoadedMetadata = useLastCallback(() => {
    const video = videoRef.current!;
    video.playbackRate = playbackRate;
    if (Math.abs(video.currentTime - lastTimeRef.current) > END_THRESHOLD) video.currentTime = lastTimeRef.current;
    // Another source may have taken the place of a refused one
    if (isWantedRef.current && isActive && video.paused) play();
  });

  const handleTimeUpdate = useLastCallback(() => {
    const video = videoRef.current!;
    if (!video.readyState || video.seeking || isScrubbingRef.current) return;

    lastTimeRef.current = video.currentTime;
    setCurrentTime(video.currentTime);
    if (!video.paused) retriesRef.current = 0;
  });

  const handlePause = useLastCallback(() => {
    if (isScrubbingRef.current) return;
    setIsPlaying(false);
    // The system may also pause the video, for example on a call
    if (isActive && videoRef.current!.readyState) isWantedRef.current = false;
  });

  const handleReadiness = useLastCallback(() => {
    const video = videoRef.current!;
    setIsWaiting(video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA && !video.ended);
  });

  useEffect(() => {
    const video = videoRef.current!;
    const handlers: Record<string, NoneToVoidFunction> = {
      loadedmetadata: handleLoadedMetadata,
      durationchange: () => {
        if (Number.isFinite(video.duration) && video.duration) setDuration(video.duration);
      },
      timeupdate: handleTimeUpdate,
      play: () => setIsPlaying(true),
      playing: () => {
        setIsPlaying(true);
        setIsWaiting(false);
        setHasFailed(false);
      },
      pause: handlePause,
      waiting: () => setIsWaiting(true),
      seeking: handleReadiness,
      seeked: handleReadiness,
      canplay: handleReadiness,
      error: () => {
        if (video.error?.code === NETWORK_ERROR) handleFailure();
      },
    };
    Object.entries(handlers).forEach(([name, handler]) => video.addEventListener(name, handler));

    return () => {
      Object.entries(handlers).forEach(([name, handler]) => video.removeEventListener(name, handler));
      window.clearTimeout(retryTimerRef.current);
    };
  }, [videoRef]);

  useEffect(() => {
    if (!url) return;
    if (isActive && !isUnsupported) {
      if (isWantedRef.current) play();
      return;
    }

    // The video goes on when an unfinished swipe brings it back
    videoRef.current!.pause();
  }, [isActive, isUnsupported, url]);

  useEffect(() => {
    videoRef.current!.muted = Boolean(isSilent || isMuted || isSoundBlocked);
  }, [isMuted, isSilent, isSoundBlocked, videoRef]);

  useEffect(() => {
    videoRef.current!.playbackRate = playbackRate;
  }, [playbackRate, videoRef]);

  useEffect(() => {
    if (timestamp) seek(timestamp);
  }, [timestamp]);

  useEffect(() => {
    if (!isWaiting || !url || !isActive || hasFailed) return undefined;

    let stalledAt = Date.now();
    let lastEnd = 0;
    const interval = window.setInterval(() => {
      const { buffered, readyState } = videoRef.current!;
      const end = (buffered.length ? buffered.end(buffered.length - 1) : 0) + readyState;
      if (end !== lastEnd) {
        lastEnd = end;
        stalledAt = Date.now();
      } else if (Date.now() - stalledAt > STALL_TIMEOUT) {
        stalledAt = Date.now();
        handleFailure();
      }
    }, STALL_CHECK_INTERVAL);

    return () => window.clearInterval(interval);
  }, [hasFailed, isActive, isWaiting, url, videoRef]);

  return {
    isPlaying,
    isWaiting: isWaiting && !isUnsupported,
    isSoundBlocked,
    isUnsupported,
    hasFailed,
    duration,
    allowSound,
    toggle,
    seek,
    retry,
    startScrubbing,
    scrub,
    stopScrubbing,
  };
}

function getIsBuffered({ buffered }: HTMLVideoElement, time: number) {
  for (let i = 0; i < buffered.length; i++) {
    if (time >= buffered.start(i) && time <= buffered.end(i)) return true;
  }
  return false;
}
