import { memo, useEffect, useRef, useState } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiAudio } from '../../../api/types';

import {
  selectCanGoNext, selectCanGoPrev, selectPlaybackItem, selectPlaybackMedia,
} from '../../../global/selectors/audioPlayer';
import * as playbackController from '../../../util/audioPlayback/playbackController';
import buildClassName from '../../../util/buildClassName';
import { getCoverColor } from '../../../plugins/music/coverColor';
import { getIsLiked, toggleLike } from '../../../plugins/music/likes';
import { getTrackTitle, splitArtists } from '../../../plugins/music/taste';
import useTrackCover from '../../../plugins/music/useTrackCover';
import useMusicState from './useMusicState';
import usePlayback from './usePlayback';
import useTrackSwipe from './useTrackSwipe';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import TrackCover from './TrackCover';

import styles from './MusicMiniPlayer.module.scss';

type StateProps = {
  audio?: ApiAudio;
  canGoNext: boolean;
  canGoPrev: boolean;
};

const MusicMiniPlayer = ({ audio, canGoNext, canGoPrev }: StateProps) => {
  const { openAudioPlaylistModal } = getActions();

  const trackRef = useRef<HTMLButtonElement>();
  const [color, setColor] = useState<string>();
  useMusicState();
  const { isPlaying } = usePlayback(!audio);
  const coverUrl = useTrackCover(audio);
  const seed = audio && (splitArtists(audio.performer)[0] || getTrackTitle(audio));
  const isLiked = Boolean(audio && getIsLiked(audio));

  useTrackSwipe(trackRef, Boolean(audio), canGoNext, canGoPrev);

  useEffect(() => {
    if (!seed) return undefined;
    let isGone = false;
    void getCoverColor(coverUrl, seed).then((value) => {
      if (!isGone) setColor(value);
    });
    return () => {
      isGone = true;
    };
  }, [coverUrl, seed]);

  const handleOpen = useLastCallback(() => openAudioPlaylistModal());
  const handleLike = useLastCallback(() => void toggleLike(audio!, coverUrl));

  if (!audio) return undefined;

  return (
    <div className={styles.root} style={color && `--tint: ${color}`}>
      <button ref={trackRef} type="button" className={styles.track} onClick={handleOpen}>
        <TrackCover audio={audio} className={styles.cover} />
        <span className={styles.text}>
          <span className={styles.title}>{getTrackTitle(audio)}</span>
          <span className={styles.subtitle}>{audio.performer}</span>
        </span>
      </button>
      <button
        type="button"
        className={buildClassName(styles.button, isLiked && styles.liked)}
        aria-label="Нравится"
        aria-pressed={isLiked}
        onClick={handleLike}
      >
        <Icon name={isLiked ? 'heart' : 'heart-outline'} />
      </button>
      <button
        type="button"
        className={styles.button}
        aria-label={isPlaying ? 'Пауза' : 'Играть'}
        onClick={playbackController.togglePlayPause}
      >
        <Icon name={isPlaying ? 'pause' : 'play'} />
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
      canGoPrev: selectCanGoPrev(global),
    };
  },
)(MusicMiniPlayer));
