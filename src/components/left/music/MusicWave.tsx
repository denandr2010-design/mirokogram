import { memo, useEffect, useRef } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiAudio } from '../../../api/types';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import {
  selectCanGoNext, selectCanGoPrev, selectPlaybackItem, selectPlaybackMedia,
} from '../../../global/selectors/audioPlayer';
import * as playbackController from '../../../util/audioPlayback/playbackController';
import buildClassName from '../../../util/buildClassName';
import { clamp } from '../../../util/math';
import { getCoverPalette, getFallbackHue } from '../../../plugins/music/coverColor';
import { getServiceTitle, isLiveAudio } from '../../../plugins/music/externalMedia';
import { getIsLiked, toggleLike } from '../../../plugins/music/likes';
import { getTopArtists, getTrackTitle, normalize, splitArtists } from '../../../plugins/music/taste';
import useTrackCover from '../../../plugins/music/useTrackCover';
import {
  getStationKey, getWaveReason, getWaveState, startWave, type Station,
} from '../../../plugins/music/wave';
import { createWaveBackdrop, type WaveBackdrop } from '../../../plugins/music/waveBackdrop';
import { getIsPowerSaving } from '../../../plugins/powerSaving';
import useMusicState from './useMusicState';
import usePlayback from './usePlayback';
import useTrackSwipe from './useTrackSwipe';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import ArtistFace from './ArtistFace';
import TrackCover from './TrackCover';

import styles from './MusicWave.module.scss';

type OwnProps = {
  isActive?: boolean;
  onTasteOpen: NoneToVoidFunction;
  onSearch: NoneToVoidFunction;
};

type StateProps = {
  audio?: ApiAudio;
  canGoNext: boolean;
  canGoPrev: boolean;
};

const STATIONS: { station: Station; title: string; hint: string; hue: number }[] = [
  { station: { kind: 'mixed' }, title: 'Моя волна', hint: 'На твой вкус', hue: 262 },
  { station: { kind: 'favorite' }, title: 'Любимое', hint: 'По сердечкам', hue: 345 },
  { station: { kind: 'new' }, title: 'Незнакомое', hint: 'Ещё не слышал', hue: 172 },
];
const LAST_STATIONS: typeof STATIONS = [
  { station: { kind: 'chats' }, title: 'Из чатов', hint: 'Что скидывали', hue: 208 },
  { station: { kind: 'open' }, title: 'Свободная', hint: 'Независимые', hue: 28 },
];
const STYLE_STATIONS = 6;
const IDLE_TITLE = 'Моя волна';
const NAMES_IN_HINT = 3;
const MIN_NAME_SIZE = 2.125;
const MAX_NAME_SIZE = 4.25;
// Widths are in the size of the letters, the room is in rems
const LETTER_WIDTH = 0.57;
const NAME_ROOM = 21.5;
const NAME_LINES = 2.4;

const MusicWave = ({
  isActive, audio, canGoNext, canGoPrev, onTasteOpen, onSearch,
}: OwnProps & StateProps) => {
  const { openAudioPlaylistModal, showNotification } = getActions();

  const rootRef = useRef<HTMLElement>();
  const canvasRef = useRef<HTMLCanvasElement>();
  const backdropRef = useRef<WaveBackdrop>();
  const reelRef = useRef<HTMLDivElement>();
  const fillRef = useRef<HTMLSpanElement>();
  useMusicState();
  const { isPlaying } = usePlayback(!isActive);
  const { station, isOn, isStarting } = getWaveState();
  const coverUrl = useTrackCover(audio);

  const artists = getTopArtists(STYLE_STATIONS);
  // A wave by an artist from elsewhere takes its place among the stations
  const styleNames = artists.map(({ name }) => name);
  if (isOn && station.kind === 'style' && !styleNames.some((name) => normalize(name) === normalize(station.artist))) {
    styleNames.unshift(station.artist);
  }
  const artist = audio && (splitArtists(audio.performer)[0] || getTrackTitle(audio));
  const seed = artist || artists[0]?.name || IDLE_TITLE;
  const isLiked = Boolean(audio && getIsLiked(audio));

  useTrackSwipe(reelRef, Boolean(audio), canGoNext, canGoPrev);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const backdrop = createWaveBackdrop(canvas);
    backdropRef.current = backdrop;
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      requestMutation(() => backdrop.resize(width, height));
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      backdrop.destroy();
      backdropRef.current = undefined;
    };
  }, []);

  useEffect(() => {
    let isGone = false;
    void getCoverPalette(coverUrl, seed).then((palette) => {
      if (isGone) return;
      backdropRef.current?.setPalette(palette);
      requestMutation(() => {
        rootRef.current?.style.setProperty('--wave-hue', String(palette.hue));
      });
    });
    return () => {
      isGone = true;
    };
  }, [coverUrl, seed]);

  const isMoving = Boolean(isActive && (isPlaying || isStarting)) && !getIsPowerSaving();
  useEffect(() => {
    backdropRef.current?.setIsMoving(isMoving && !document.body.classList.contains('no-page-transitions'));
  }, [isMoving]);

  const getProgress = playbackController.getProgressSignal();
  useEffect(() => {
    const fill = fillRef.current;
    if (!fill || !isActive) return;
    const progress = clamp(getProgress(), 0, 1);
    requestMutation(() => {
      fill.style.transform = `scaleX(${progress})`;
    });
  }, [getProgress, isActive, audio]);

  const handleStart = useLastCallback(async (next: Station) => {
    let message: string | undefined;
    try {
      if (!await startWave(next)) {
        if (next.kind === 'mixed' || next.kind === 'favorite') {
          message = 'Добавь пару любимых исполнителей, и волна заиграет';
          onTasteOpen();
        } else {
          message = 'Здесь пока ничего не нашлось, попробуй другую станцию';
        }
      }
    } catch {
      message = 'Волна не включилась: нет связи';
    }
    if (message) showNotification({ message });
  });

  const handlePlay = useLastCallback(() => {
    if (isStarting) return;
    if (audio) playbackController.togglePlayPause();
    else void handleStart(station);
  });

  const handleLike = useLastCallback(() => void toggleLike(audio!, coverUrl));

  const handleStationClick = useLastCallback((next: Station) => {
    const isSame = getStationKey(next) === getStationKey(station);
    if (isOn && isSame) playbackController.togglePlayPause();
    else void handleStart(next);
  });

  const note = isStarting ? 'Подбираю треки…'
    : audio ? (isOn && getWaveReason(audio.id)) || getServiceTitle(audio.id)
      : describeTaste(artists.map(({ name }) => name));

  function renderStation({ station: current, title, hint, hue }: typeof STATIONS[number]) {
    const isCurrent = isOn && getStationKey(current) === getStationKey(station);
    return (
      <button
        key={getStationKey(current)}
        type="button"
        className={buildClassName(styles.station, isCurrent && styles.current)}
        style={`--hue: ${hue}`}
        aria-pressed={isCurrent}
        onClick={() => handleStationClick(current)}
      >
        <span className={styles.stationArt}>
          {current.kind === 'style' ? <ArtistFace name={current.artist} /> : <StationArt kind={current.kind} />}
        </span>
        <span className={styles.stationTitle}>{title}</span>
        <small>{hint}</small>
      </button>
    );
  }

  return (
    <section ref={rootRef} className={styles.root}>
      <canvas ref={canvasRef} className={styles.backdrop} />
      <header className={styles.header}>
        <button type="button" className={styles.round} aria-label="Мой вкус" onClick={onTasteOpen}>
          <Icon name="tools" />
        </button>
        <button type="button" className={styles.round} aria-label="Найти музыку" onClick={onSearch}>
          <Icon name="search" />
        </button>
      </header>

      <div ref={reelRef} className={buildClassName(styles.stage, isPlaying && styles.playing)}>
        <h1 className={styles.name} style={`--name-size: ${getNameSize(artist || IDLE_TITLE)}rem`}>
          {artist || IDLE_TITLE}
        </h1>
        {audio ? (
          <button
            type="button"
            className={styles.coverButton}
            aria-label="Открыть плеер"
            onClick={() => openAudioPlaylistModal()}
          >
            <TrackCover audio={audio} className={styles.cover} />
          </button>
        ) : (
          <button
            type="button"
            className={buildClassName(styles.start, isStarting && styles.starting)}
            aria-label="Включить волну"
            onClick={handlePlay}
          >
            <Icon name="play" />
          </button>
        )}
      </div>

      {audio && (
        <div className={styles.controls}>
          <button
            type="button"
            className={buildClassName(styles.round, styles.big)}
            aria-label={isPlaying ? 'Пауза' : 'Играть'}
            onClick={handlePlay}
          >
            <Icon name={isPlaying ? 'pause' : 'play'} />
          </button>
          <button type="button" className={styles.track} onClick={() => openAudioPlaylistModal()}>
            {!isLiveAudio(audio.id) && <span ref={fillRef} className={styles.fill} />}
            <span className={styles.trackTitle}>{getTrackTitle(audio)}</span>
          </button>
          <button
            type="button"
            className={buildClassName(styles.round, styles.big, isLiked && styles.liked)}
            aria-label="Нравится"
            aria-pressed={isLiked}
            onClick={handleLike}
          >
            <Icon name={isLiked ? 'heart' : 'heart-outline'} />
          </button>
        </div>
      )}
      <p className={styles.note}>{note}</p>

      <div className={styles.stations}>
        {STATIONS.map(renderStation)}
        {styleNames.map((name) => renderStation({
          station: { kind: 'style', artist: name }, title: name, hint: 'И похожие', hue: getFallbackHue(name),
        }))}
        {LAST_STATIONS.map(renderStation)}
      </div>
    </section>
  );
};

const StationArt = ({ kind }: { kind: Station['kind'] }) => {
  if (kind === 'mixed') {
    return (
      <span className={styles.bars}>
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
    );
  }
  if (kind === 'favorite') return <Icon name="heart" />;
  if (kind === 'chats') return <Icon name="chats-badge" />;
  if (kind === 'open') return <Icon name="web" />;
  return <Icon name="star" />;
};

function describeTaste(names: string[]) {
  if (!names.length) return 'Без конца, под твой вкус';
  return names.slice(0, NAMES_IN_HINT).join(', ') + (names.length > NAMES_IN_HINT ? ' и другие' : '');
}

// As large as the longest word lets it be, in three lines at most
function getNameSize(name: string) {
  const longest = Math.max(...name.split(/\s+/).map((word) => word.length));
  const byWord = NAME_ROOM / (longest * LETTER_WIDTH);
  const byLines = (NAME_ROOM * NAME_LINES) / (name.length * LETTER_WIDTH);
  return clamp(Math.min(byWord, byLines), MIN_NAME_SIZE, MAX_NAME_SIZE);
}

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const media = selectPlaybackMedia(global, selectPlaybackItem(global));
    return {
      audio: media?.mediaType === 'audio' ? media : undefined,
      canGoNext: selectCanGoNext(global),
      canGoPrev: selectCanGoPrev(global),
    };
  },
)(MusicWave));
