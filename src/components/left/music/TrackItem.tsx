import { memo } from '../../../lib/teact/teact';

import type { ApiAudio } from '../../../api/types';
import type { IconName } from '../../../types/icons';

import buildClassName from '../../../util/buildClassName';
import { formatMediaDuration } from '../../../util/dates/duration';
import { isLiveAudio } from '../../../plugins/music/externalMedia';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import TrackCover from './TrackCover';

import styles from './TrackItem.module.scss';

type OwnProps = {
  audio: ApiAudio;
  isCurrent?: boolean;
  isPlaying?: boolean;
  actionIcon?: IconName;
  actionTitle?: string;
  isActionActive?: boolean;
  onPlay: (id: string) => void;
  onAction?: (id: string) => void;
};

const TrackItem = ({
  audio, isCurrent, isPlaying, actionIcon, actionTitle, isActionActive, onPlay, onAction,
}: OwnProps) => {
  const handlePlay = useLastCallback(() => onPlay(audio.id));
  const handleAction = useLastCallback(() => onAction?.(audio.id));

  return (
    <div className={buildClassName(styles.root, isCurrent && styles.current)}>
      <button type="button" className={styles.main} onClick={handlePlay}>
        <span className={styles.coverBox}>
          <TrackCover audio={audio} className={styles.cover} />
          {isCurrent && (
            <span className={buildClassName(styles.bars, isPlaying && styles.moving)}>
              <i />
              <i />
              <i />
            </span>
          )}
        </span>
        <span className={styles.text}>
          <span className={styles.title}>{audio.title || audio.fileName}</span>
          <span className={styles.subtitle}>
            {audio.performer || 'Неизвестный исполнитель'}
          </span>
        </span>
        <span className={styles.duration}>
          {isLiveAudio(audio.id) ? 'эфир' : formatMediaDuration(audio.duration)}
        </span>
      </button>
      {actionIcon && (
        <button
          type="button"
          className={buildClassName(styles.action, isActionActive && styles.active)}
          aria-label={actionTitle}
          aria-pressed={isActionActive}
          onClick={handleAction}
        >
          <Icon name={actionIcon} />
        </button>
      )}
    </div>
  );
};

export default memo(TrackItem);
