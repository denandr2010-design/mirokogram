import { memo } from '../../../lib/teact/teact';

import type { ApiAudio } from '../../../api/types';

import buildClassName from '../../../util/buildClassName';
import { getFallbackHue } from '../../../plugins/music/coverColor';
import useTrackCover from '../../../plugins/music/useTrackCover';

import Icon from '../../common/icons/Icon';

import styles from './TrackCover.module.scss';

type OwnProps = {
  audio?: ApiAudio;
  className?: string;
};

const TrackCover = ({ audio, className }: OwnProps) => {
  const coverUrl = useTrackCover(audio);

  return (
    <div
      className={buildClassName(styles.root, className)}
      style={`--cover-hue: ${getFallbackHue(audio?.title || audio?.fileName || '')}`}
    >
      {coverUrl ? <img src={coverUrl} alt="" draggable={false} /> : <Icon name="music-note" />}
    </div>
  );
};

export default memo(TrackCover);
