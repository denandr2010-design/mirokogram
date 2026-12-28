import { useEffect, useRef, useState } from '../lib/teact/teact';

import { getIsScrolling } from './calmScroll';
import { getFeatureText } from './features';
import { getIsAllowedToSpend } from './powerSaving';

import useLastCallback from '../hooks/useLastCallback';

// A chat can show dozens of reactions. They play a few at a time, one after another, and only while nothing scrolls

const MAX_PLAYING = 6;
const RETRY_DELAY = 200;
const REPEAT_DELAYS = [4000, 9000];

const queue: NoneToVoidFunction[] = [];
let playingCount = 0;
let timer: number | undefined;

export function getAreReactionsLive() {
  return getFeatureText('reactionsMotion') !== 'off' && getIsAllowedToSpend('animatedEmoji');
}

/** Tells when a reaction that is seen may play. It has to call `finish` at the end */
export default function useReactionTurn(isSeen: boolean) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [round, setRound] = useState(0);
  const isPlayingRef = useRef(false);
  const repeatTimerRef = useRef<number>();

  const release = useLastCallback(() => {
    if (!isPlayingRef.current) return;
    isPlayingRef.current = false;
    playingCount--;
    runQueue();
  });

  useEffect(() => {
    if (!isSeen) return undefined;
    const start = () => {
      isPlayingRef.current = true;
      setIsPlaying(true);
    };
    queue.push(start);
    runQueue();
    return () => {
      const index = queue.indexOf(start);
      if (index >= 0) queue.splice(index, 1);
      window.clearTimeout(repeatTimerRef.current);
      release();
      setIsPlaying(false);
    };
  }, [isSeen, round, release]);

  const finish = useLastCallback(() => {
    if (!isPlayingRef.current) return;
    release();
    setIsPlaying(false);
    if (getFeatureText('reactionsMotion') !== 'always') return;
    const [min, max] = REPEAT_DELAYS;
    repeatTimerRef.current = window.setTimeout(() => setRound(round + 1), min + Math.random() * (max - min));
  });

  return { isPlaying, finish };
}

function runQueue() {
  window.clearTimeout(timer);
  if (!queue.length) return;
  if (getIsScrolling()) {
    timer = window.setTimeout(runQueue, RETRY_DELAY);
    return;
  }
  while (queue.length && playingCount < MAX_PLAYING) {
    playingCount++;
    queue.shift()!();
  }
}
