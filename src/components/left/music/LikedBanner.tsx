import { memo } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import * as playbackController from '../../../util/audioPlayback/playbackController';
import buildClassName from '../../../util/buildClassName';
import { getFallbackHue } from '../../../plugins/music/coverColor';
import { getTopArtists, normalize, splitArtists } from '../../../plugins/music/taste';
import { getWaveState, startWave } from '../../../plugins/music/wave';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';

import styles from './LikedBanner.module.scss';

type OwnProps = {
  isPlaying?: boolean;
  performer?: string;
};

type Bar = { key: string; hue?: number; height: number };

const BARS_COUNT = 40;
const MAX_ARTISTS = 9;

/** The wave of what is loved already */
const LikedBanner = ({ isPlaying, performer }: OwnProps) => {
  const { showNotification } = getActions();
  const { station, isOn, isStarting } = getWaveState();
  const isCurrent = isOn && station.kind === 'favorite';

  const bars = buildBars(getTopArtists(MAX_ARTISTS));
  const currentKeys = isCurrent ? splitArtists(performer).map(normalize) : [];
  const isArtistShown = bars.some(({ key }) => currentKeys.includes(key));

  const handlePlay = useLastCallback(async () => {
    if (isStarting) return;
    if (isCurrent) {
      playbackController.togglePlayPause();
      return;
    }
    const isStarted = await startWave({ kind: 'favorite' }).catch(() => false);
    if (!isStarted) showNotification({ message: 'Не включилось: поставь пару сердечек или проверь связь' });
  });

  return (
    <button
      type="button"
      className={buildClassName(styles.root, isCurrent && isPlaying && styles.playing)}
      onClick={handlePlay}
    >
      <span className={buildClassName(styles.bars, isArtistShown && styles.focused)} aria-hidden>
        {bars.map(({ key, hue, height }, index) => (
          <i
            key={index}
            className={buildClassName(currentKeys.includes(key) && styles.current)}
            style={`--height: ${height}%;${hue === undefined ? '' : ` --hue: ${hue}`}`}
            data-colored={hue === undefined ? undefined : true}
          />
        ))}
      </span>
      <span className={styles.play}><Icon name={isCurrent && isPlaying ? 'pause' : 'play'} /></span>
      <span className={styles.text}>
        <span className={styles.title}>Волна по любимому</span>
        <span className={styles.hint}>
          {isStarting ? 'Подбираю треки…' : 'Твои сердечки и те, кого ты слушаешь чаще всего'}
        </span>
      </span>
    </button>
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

export default memo(LikedBanner);
