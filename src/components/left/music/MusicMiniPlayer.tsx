import { memo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiAudio } from '../../../api/types';

import { selectCanGoNext, selectPlaybackItem, selectPlaybackMedia } from '../../../global/selectors/audioPlayer';
import * as playbackController from '../../../util/audioPlayback/playbackController';
import usePlayback from './usePlayback';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import TrackCover from './TrackCover';

import styles from './MusicMiniPlayer.module.scss';

type StateProps = {
  audio?: ApiAudio;
  canGoNext: boolean;
};

const MusicMiniPlayer = ({ audio, canGoNext }: StateProps) => {
  const { openAudioPlaylistModal, playNextTrack } = getActions();

  const { isPlaying } = usePlayback(!audio);
  const handleNext = useLastCallback(() => playNextTrack({}));
  const handleOpen = useLastCallback(() => openAudioPlaylistModal());

  if (!audio) return undefined;

  return (
    <div className={styles.root}>
      <button type="button" className={styles.track} onClick={handleOpen}>
        <TrackCover audio={audio} className={styles.cover} />
        <span className={styles.text}>
          <span className={styles.title}>{audio.title || audio.fileName}</span>
          <span className={styles.subtitle}>{audio.performer}</span>
        </span>
      </button>
      <button
        type="button"
        className={styles.button}
        aria-label={isPlaying ? 'Пауза' : 'Играть'}
        onClick={playbackController.togglePlayPause}
      >
        <Icon name={isPlaying ? 'pause' : 'play'} />
      </button>
      <button
        type="button"
        className={styles.button}
        aria-label="Следующий"
        disabled={!canGoNext}
        onClick={handleNext}
      >
        <Icon name="skip-next" />
      </button>
    </div>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    const media = selectPlaybackMedia(global, selectPlaybackItem(global));
    return {
      audio: media?.mediaType === 'audio' ? media : undefined,
      canGoNext: selectCanGoNext(global),
    };
  },
)(MusicMiniPlayer));
