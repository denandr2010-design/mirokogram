import {
  memo, useEffect, useLayoutEffect, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiDimensions, StoryboardInfo } from '../../../api/types';
import type { TapSide } from './usePhoneGestures';

import buildClassName from '../../../util/buildClassName';
import stopEvent from '../../../util/stopEvent';
import { getFeatureText, getIsFeatureOn } from '../../../plugins/features';
import { fitDimensions } from '../../common/helpers/mediaDimensions';
import usePhoneGestures from './usePhoneGestures';
import usePhonePlayback from './usePhonePlayback';

import useDerivedState from '../../../hooks/useDerivedState';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';
import usePictureInPicture from '../../../hooks/usePictureInPicture';
import useVideoCleanup from '../../../hooks/useVideoCleanup';
import useWindowSize from '../../../hooks/window/useWindowSize';
import useControlsSignal from '../hooks/useControlsSignal';

import Icon from '../../common/icons/Icon';
import Spinner from '../../ui/Spinner';
import PhoneTimeline from './PhoneTimeline';
import PhoneVideoIcon from './PhoneVideoIcon';

import styles from './PhoneVideoPlayer.module.scss';

type OwnProps = {
  url?: string;
  storyboardInfo?: StoryboardInfo;
  isGif?: boolean;
  posterData?: string;
  dimensions: ApiDimensions;
  duration: number;
  loadProgress?: number;
  isActive: boolean;
  isMuted: boolean;
  playbackRate: number;
  timestamp?: number;
  onVideoSizeLoad: (size: ApiDimensions) => void;
};

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const HIDE_DELAY = 3000;
const OPEN_MENU_SELECTOR = '.MediaViewerActions-mobile .bubble.open';
const SKIP_HINT_DURATION = 700;
const LOOP_MAX_DURATION = 30;
const SKIP_STEP_DEFAULT = 10;
const HOLD_RATE_DEFAULT = 2;

const PhoneVideoPlayer = ({
  url, storyboardInfo, isGif, posterData, dimensions, duration: knownDuration, loadProgress, isActive, isMuted,
  playbackRate, timestamp, onVideoSizeLoad,
}: OwnProps) => {
  const { setMediaViewerMuted, setMediaViewerPlaybackRate, setMediaViewerHidden } = getActions();
  const lang = useLang();

  const rootRef = useRef<HTMLDivElement>();
  const videoRef = useRef<HTMLVideoElement>();
  const [isRotated, setIsRotated] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [isHeld, setIsHeld] = useState(false);
  const [isRateMenuOpen, setIsRateMenuOpen] = useState(false);
  const [skipHint, setSkipHint] = useState<{ side: TapSide; seconds: number } | undefined>();
  const [activity, setActivity] = useState(0);
  const { width: windowWidth, height: windowHeight } = useWindowSize();
  const [getAreControlsShown, setAreControlsShown] = useControlsSignal();
  const areControlsShown = useDerivedState(getAreControlsShown);

  const skipStep = Number(getFeatureText('videoSkip')) || SKIP_STEP_DEFAULT;
  const holdRate = Number(getFeatureText('videoHold')) || HOLD_RATE_DEFAULT;

  const playback = usePhonePlayback({
    videoRef,
    url,
    isActive,
    isMuted,
    isSilent: isGif,
    playbackRate: isHeld ? holdRate : playbackRate,
    timestamp,
    knownDuration,
  });
  const {
    isPlaying, isWaiting, isSoundBlocked, isUnsupported, hasFailed, duration,
  } = playback;
  const isLooped = isGif || (duration > 0 && duration <= LOOP_MAX_DURATION && !getIsFeatureOn('videoNoLoop'));
  const hasControls = !isGif && !isUnsupported;

  const isWindowUpright = windowHeight > windowWidth;
  const canRotate = hasControls && dimensions.width > dimensions.height && isWindowUpright;
  const isSideways = isRotated && canRotate;
  const size = isSideways
    ? fitDimensions(dimensions, { width: windowHeight, height: windowWidth })
    : fitDimensions(dimensions, { width: windowWidth, height: windowHeight });

  const [isPipSupported, enterPip] = usePictureInPicture(
    videoRef,
    useLastCallback(() => setMediaViewerHidden({ isHidden: true })),
    useLastCallback(() => setMediaViewerHidden({ isHidden: false })),
  );

  useVideoCleanup(videoRef);

  useHistoryBack({
    isActive: isSideways,
    onBack: () => setIsRotated(false),
  });

  const keepControls = useLastCallback(() => {
    setAreControlsShown(true, true);
    setActivity((current) => current + 1);
  });

  usePhoneGestures({
    rootRef,
    isRotated: isSideways,
    onTap: () => {
      if (isRateMenuOpen) {
        setIsRateMenuOpen(false);
        return;
      }
      if (areControlsShown) {
        setAreControlsShown(false);
      } else {
        keepControls();
      }
    },
    onSideTaps: (side) => {
      if (!hasControls || !duration) return;
      const isSameSide = skipHint?.side === side;
      setSkipHint({ side, seconds: (isSameSide ? skipHint.seconds : 0) + skipStep });
      skip(side);
    },
    onHold: (shouldHold) => {
      if (shouldHold && (!isPlaying || !hasControls || getFeatureText('videoHold') === 'none')) return false;
      setIsHeld(shouldHold);
      return true;
    },
  });

  useEffect(() => {
    if (!skipHint) return undefined;
    const timeout = window.setTimeout(() => setSkipHint(undefined), SKIP_HINT_DURATION);
    return () => window.clearTimeout(timeout);
  }, [skipHint]);

  useEffect(() => {
    if (!areControlsShown || !isPlaying || isScrubbing || isRateMenuOpen) return undefined;
    const timeout = window.setTimeout(() => {
      if (document.querySelector(OPEN_MENU_SELECTOR)) {
        keepControls();
      } else {
        setAreControlsShown(false);
      }
    }, HIDE_DELAY);
    return () => window.clearTimeout(timeout);
  }, [activity, areControlsShown, isPlaying, isRateMenuOpen, isScrubbing, setAreControlsShown]);

  useEffect(() => {
    if (!areControlsShown) setIsRateMenuOpen(false);
  }, [areControlsShown]);

  // The name of the sender and the caption come and go together with the controls
  useLayoutEffect(() => {
    if (!isActive) return undefined;
    document.body.classList.toggle('phone-video-clean', !areControlsShown || isSideways || isScrubbing);
    return () => document.body.classList.remove('phone-video-clean');
  }, [areControlsShown, isActive, isScrubbing, isSideways]);

  function skip(side: TapSide) {
    playback.seek(videoRef.current!.currentTime + side * skipStep);
  }

  function handleSkipClick(side: TapSide) {
    skip(side);
    keepControls();
  }

  function handlePlayClick() {
    if (hasFailed) {
      playback.retry();
    } else {
      playback.toggle();
    }
    keepControls();
  }

  function handleSoundClick() {
    if (isSoundBlocked) {
      playback.allowSound();
    } else {
      // Safari lets the sound in only while the touch is being handled
      videoRef.current!.muted = !isMuted;
      setMediaViewerMuted({ isMuted: !isMuted });
    }
    keepControls();
  }

  function handleRateClick(rate: number) {
    setMediaViewerPlaybackRate({ playbackRate: rate });
    setIsRateMenuOpen(false);
    keepControls();
  }

  const areButtonsShown = areControlsShown && !isScrubbing && !isHeld && !skipHint;
  const isSoundOff = isMuted || isSoundBlocked;
  const isLoading = isActive && isWaiting && !hasFailed;

  return (
    <div
      ref={rootRef}
      className={buildClassName(
        styles.root,
        'PhoneVideoPlayer',
        isSideways && 'phone-video-rotated',
        areControlsShown && styles.withControls,
      )}
      onContextMenu={stopEvent}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className={buildClassName(styles.screen, isSideways && styles.sideways)}
        style={isSideways ? `width: ${windowHeight}px; height: ${windowWidth}px` : undefined}
      >
        <video
          ref={videoRef}
          id="media-viewer-video"
          className={styles.video}
          style={`width: ${size.width}px; height: ${size.height}px; background-image: url(${posterData})`}
          src={url}
          loop={isLooped}
          playsInline
          disableRemotePlayback
          controlsList="nodownload"
          onLoadedMetadata={(e) => {
            const { videoWidth: width, videoHeight: height } = e.currentTarget;
            if (width && height) onVideoSizeLoad({ width, height });
          }}
          onEnded={keepControls}
        />

        {skipHint && (
          <div className={buildClassName(styles.skipHint, skipHint.side > 0 && styles.skipForward)}>
            <span key={skipHint.seconds} className={styles.skipArrows}>
              {skipHint.side > 0 ? '›››' : '‹‹‹'}
            </span>
            {`${skipHint.seconds} сек`}
          </div>
        )}
        {isHeld && <div className={styles.holdHint}>{`${holdRate}× ›››`}</div>}

        {isLoading && (
          <div className={buildClassName(styles.loading, areButtonsShown && hasControls && styles.behindButtons)}>
            <Spinner color="white" />
            {!url && Boolean(loadProgress) && (
              <span className={styles.loadProgress}>{`${Math.round(loadProgress * 100)}%`}</span>
            )}
          </div>
        )}

        {hasControls && (
          <div className={buildClassName(styles.center, areButtonsShown && styles.shown)} inert={!areButtonsShown}>
            <button
              type="button"
              className={buildClassName(styles.round, 'phone-video-controls')}
              aria-label={`Назад на ${skipStep} секунд`}
              onClick={() => handleSkipClick(-1)}
            >
              <PhoneVideoIcon name="back" text={skipStep} />
            </button>
            <button
              type="button"
              className={buildClassName(styles.round, styles.play, 'phone-video-controls')}
              aria-label={lang(isPlaying ? 'AccActionPause' : 'AccActionPlay')}
              onClick={handlePlayClick}
            >
              <Icon name={hasFailed ? 'reload' : isPlaying ? 'pause' : 'play'} />
            </button>
            <button
              type="button"
              className={buildClassName(styles.round, 'phone-video-controls')}
              aria-label={`Вперёд на ${skipStep} секунд`}
              onClick={() => handleSkipClick(1)}
            >
              <PhoneVideoIcon name="forward" text={skipStep} />
            </button>
          </div>
        )}
        {hasFailed && <div className={styles.failure}>Видео не загрузилось. Проверь сеть и попробуй ещё раз</div>}

        {hasControls && (
          <div
            className={buildClassName(
              styles.panel, 'phone-video-controls', areControlsShown && !isHeld && styles.shown,
            )}
            inert={!areControlsShown}
          >
            <PhoneTimeline
              videoRef={videoRef}
              duration={duration}
              storyboardInfo={storyboardInfo}
              isPlaying={isPlaying}
              isShown={areControlsShown}
              isRotated={isSideways}
              playback={playback}
              onScrubbingChange={setIsScrubbing}
            />
            <div className={styles.buttons}>
              <button
                type="button"
                className={buildClassName(styles.button, isSoundBlocked && styles.wide)}
                aria-label={isSoundOff ? 'Включить звук' : 'Выключить звук'}
                onClick={handleSoundClick}
              >
                <Icon name={isSoundOff ? 'muted' : 'speaker'} />
                {isSoundBlocked && <span>Включить звук</span>}
              </button>
              <div className={styles.spacer} />
              <button
                type="button"
                className={styles.button}
                aria-label={lang('PlayerPlaybackRate')}
                aria-expanded={isRateMenuOpen}
                onClick={() => setIsRateMenuOpen(!isRateMenuOpen)}
              >
                <span className={styles.rate}>{formatRate(playbackRate)}</span>
              </button>
              {isPipSupported && (
                <button
                  type="button"
                  className={styles.button}
                  aria-label={lang('VideoPlayerPictureInPicture')}
                  onClick={enterPip}
                >
                  <Icon name="pip" />
                </button>
              )}
              {canRotate && (
                <button
                  type="button"
                  className={styles.button}
                  aria-label={isSideways ? 'Свернуть' : 'На весь экран'}
                  onClick={() => {
                    setIsRotated(!isRotated);
                    keepControls();
                  }}
                >
                  <PhoneVideoIcon name={isSideways ? 'unrotate' : 'rotate'} />
                </button>
              )}
            </div>
            {isRateMenuOpen && (
              <div className={styles.rateMenu}>
                {PLAYBACK_RATES.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    className={buildClassName(styles.rateItem, rate === playbackRate && styles.selected)}
                    aria-pressed={rate === playbackRate}
                    onClick={() => handleRateClick(rate)}
                  >
                    {formatRate(rate)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

function formatRate(rate: number) {
  return `${String(rate).replace('.', ',')}×`;
}

export default memo(PhoneVideoPlayer);
