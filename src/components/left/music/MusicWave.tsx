import { memo, useEffect } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import * as playbackController from '../../../util/audioPlayback/playbackController';
import buildClassName from '../../../util/buildClassName';
import { getFallbackHue } from '../../../plugins/music/coverColor';
import {
  getTopArtists, loadTaste, normalize, splitArtists, subscribeToTaste,
} from '../../../plugins/music/taste';
import { getWaveState, setWaveMode, startWave, subscribeToWave, type WaveMode } from '../../../plugins/music/wave';

import useForceUpdate from '../../../hooks/useForceUpdate';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';

import styles from './MusicWave.module.scss';

type OwnProps = {
  isPlaying?: boolean;
  performer?: string;
  onTasteOpen: NoneToVoidFunction;
};

type Bar = { key: string; hue?: number; height: number };

const MODES: [mode: WaveMode, title: string][] = [
  ['mixed', 'Всё'], ['favorite', 'Любимое'], ['new', 'Незнакомое'],
];
const BARS_COUNT = 40;
const MAX_ARTISTS = 9;
const NAMES_COUNT = 3;

const MusicWave = ({ isPlaying, performer, onTasteOpen }: OwnProps) => {
  const { showNotification } = getActions();
  const forceUpdate = useForceUpdate();
  const { mode, isOn, isStarting } = getWaveState();
  const isActive = isOn && isPlaying;

  useEffect(() => {
    void loadTaste().then(forceUpdate);
    const unsubscribers = [subscribeToWave(forceUpdate), subscribeToTaste(forceUpdate)];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [forceUpdate]);

  const artists = getTopArtists(MAX_ARTISTS);
  const bars = buildBars(artists);
  const currentKeys = isOn ? splitArtists(performer).map(normalize) : [];
  const isCurrentShown = bars.some(({ key }) => currentKeys.includes(key));

  const handlePlay = useLastCallback(async () => {
    if (isStarting) return;
    if (isOn) {
      playbackController.togglePlayPause();
      return;
    }
    let message: string | undefined;
    try {
      if (!await startWave()) {
        message = 'Добавь пару любимых исполнителей, и волна заиграет';
        onTasteOpen();
      }
    } catch {
      message = 'Волна не включилась: нет связи с Telegram';
    }
    if (message) showNotification({ message });
  });

  return (
    <section className={buildClassName(styles.root, isActive && styles.playing, isStarting && styles.starting)}>
      <div className={buildClassName(styles.bars, isCurrentShown && styles.focused)} aria-hidden>
        {bars.map(({ key, hue, height }, index) => (
          <i
            key={index}
            className={buildClassName(currentKeys.includes(key) && styles.current)}
            style={`--height: ${height}%;${hue === undefined ? '' : ` --hue: ${hue}`}`}
            data-colored={hue === undefined ? undefined : true}
          />
        ))}
      </div>

      <button type="button" className={styles.main} onClick={handlePlay}>
        <span className={styles.play}><Icon name={isActive ? 'pause' : 'play'} /></span>
        <span className={styles.text}>
          <span className={styles.title}>Моя волна</span>
          <span className={styles.hint}>
            {isStarting ? 'Подбираю треки…' : describeTaste(artists.map(({ name }) => name))}
          </span>
        </span>
      </button>

      <div className={styles.modes}>
        {MODES.map(([key, title]) => (
          <button
            key={key}
            type="button"
            className={buildClassName(styles.mode, key === mode && styles.chosen)}
            aria-pressed={key === mode}
            onClick={() => setWaveMode(key)}
          >
            {title}
          </button>
        ))}
        <button type="button" className={buildClassName(styles.mode, styles.taste)} onClick={onTasteOpen}>
          Мой вкус
        </button>
      </div>
    </section>
  );
};

// Every loved artist gets a stretch of the wave: the more it is loved, the longer and the higher the stretch
function buildBars(artists: { name: string; score: number }[]): Bar[] {
  if (!artists.length) {
    return Array.from({ length: BARS_COUNT }, (_, index) => ({ key: '', height: getHeight(index, 0.45) }));
  }
  const weights = artists.map(({ score }) => Math.sqrt(score));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const [top] = weights;
  let end = 0;
  const ends = weights.map((weight) => {
    end += (weight / total) * BARS_COUNT;
    return end;
  });
  return Array.from({ length: BARS_COUNT }, (_, index) => {
    const position = ends.findIndex((value) => index + 0.5 <= value);
    const artist = artists[position === -1 ? artists.length - 1 : position];
    const weight = weights[artists.indexOf(artist)];
    return {
      key: normalize(artist.name),
      hue: getFallbackHue(artist.name),
      height: getHeight(index, 0.45 + 0.55 * (weight / top)),
    };
  });
}

// Uneven as a recorded voice, yet the same at every visit
function getHeight(index: number, share: number) {
  const noise = Math.abs(Math.sin(index * 12.9898) * 43758.5453) % 1;
  return Math.round(100 * share * (0.3 + 0.7 * noise));
}

function describeTaste(names: string[]) {
  if (!names.length) return 'Без конца, под твой вкус';
  return names.slice(0, NAMES_COUNT).join(', ') + (names.length > NAMES_COUNT ? ' и другие' : '');
}

export default memo(MusicWave);
