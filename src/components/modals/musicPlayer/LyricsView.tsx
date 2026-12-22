import { memo, useEffect, useRef, useState } from '../../../lib/teact/teact';

import type { ApiAudio } from '../../../api/types';

import { requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import * as playbackController from '../../../util/audioPlayback/playbackController';
import buildClassName from '../../../util/buildClassName';
import { getLineIndex, loadLyrics, type Lyrics } from '../../../plugins/music/lyrics';

import useLastCallback from '../../../hooks/useLastCallback';

import Loading from '../../ui/Loading';

import styles from './LyricsView.module.scss';

type OwnProps = {
  audio: ApiAudio;
  isExpanded: boolean;
};

type State = { audioId?: string; lyrics?: Lyrics; hasFailed?: boolean };

const CHECK_INTERVAL = 150;
// A line lights up a little before it is sung, while the scrolling to it goes on
const LEAD = 0.25;
const HAND_SCROLL_PAUSE = 3000;

const LyricsView = ({ audio, isExpanded }: OwnProps) => {
  const scrollerRef = useRef<HTMLDivElement>();
  const lastTouchRef = useRef(0);
  const [{ audioId, lyrics, hasFailed }, setState] = useState<State>({});
  const [activeIndex, setActiveIndex] = useState(-1);
  const [attempt, setAttempt] = useState(0);

  const isReady = audioId === audio.id;
  const lines = isReady ? lyrics?.lines : undefined;

  useEffect(() => {
    let isGone = false;
    loadLyrics(audio).then((found) => {
      if (!isGone) setState({ audioId: audio.id, lyrics: found });
    }, () => {
      if (!isGone) setState({ audioId: audio.id, hasFailed: true });
    });
    return () => {
      isGone = true;
    };
  }, [audio, attempt]);

  useEffect(() => {
    if (!lines) return undefined;
    const update = () => setActiveIndex(getLineIndex(lines, playbackController.getCurrentTime() + LEAD));
    update();
    const timer = window.setInterval(update, CHECK_INTERVAL);
    return () => window.clearInterval(timer);
  }, [lines]);

  useEffect(() => {
    if (!lines || Date.now() - lastTouchRef.current < HAND_SCROLL_PAUSE) return;
    requestMeasure(() => {
      const scroller = scrollerRef.current;
      const line = scroller?.children[Math.max(0, activeIndex)] as HTMLElement | undefined;
      if (!scroller || !line) return;
      const top = line.offsetTop - (scroller.clientHeight - line.offsetHeight) / 2;
      requestMutation(() => scroller.scrollTo({ top, behavior: 'smooth' }));
    });
  }, [lines, activeIndex, isExpanded]);

  const handleTouch = useLastCallback(() => {
    lastTouchRef.current = Date.now();
  });

  const handleSeek = useLastCallback((time: number) => {
    lastTouchRef.current = 0;
    playbackController.seek(time);
  });

  const handleRetry = useLastCallback(() => {
    setState({});
    setAttempt((current) => current + 1);
  });

  if (!isReady) return <div className={styles.message}><Loading color="white" /></div>;

  if (hasFailed) {
    return (
      <div className={styles.message}>
        Не получилось загрузить текст
        <button type="button" className={styles.retry} onClick={handleRetry}>Ещё раз</button>
      </div>
    );
  }

  if (lines) {
    return (
      <div
        ref={scrollerRef}
        className={buildClassName(styles.scroller, styles.synced, 'no-scrollbar')}
        onTouchStart={handleTouch}
        onTouchMove={handleTouch}
      >
        {lines.map(({ time, text }, index) => (
          <button
            key={index}
            type="button"
            className={buildClassName(styles.line, index === activeIndex && styles.active)}
            onClick={() => handleSeek(time)}
          >
            {text || '♪'}
          </button>
        ))}
      </div>
    );
  }

  if (!lyrics?.text) return <div className={styles.message}>Текст этой песни не нашёлся</div>;

  return <div className={buildClassName(styles.scroller, styles.plain, 'no-scrollbar')}>{lyrics.text}</div>;
};

export default memo(LyricsView);
