import { memo } from '../../../lib/teact/teact';

import type { ApiAudio } from '../../../api/types';

import buildClassName from '../../../util/buildClassName';
import { getFallbackHue } from '../../../plugins/music/coverColor';
import { isLiveAudio } from '../../../plugins/music/externalMedia';
import { splitArtists } from '../../../plugins/music/taste';
import useTrackCover from '../../../plugins/music/useTrackCover';

import Icon from '../../common/icons/Icon';

import styles from './TrackCover.module.scss';

type OwnProps = {
  audio?: ApiAudio;
  className?: string;
};

const TrackCover = ({ audio, className }: OwnProps) => {
  const coverUrl = useTrackCover(audio);
  const name = splitArtists(audio?.performer)[0] || audio?.title || audio?.fileName || '';
  const letters = audio && !isLiveAudio(audio.id) ? getLetters(name) : undefined;

  return (
    <div
      className={buildClassName(styles.root, className)}
      style={`--cover-hue: ${getFallbackHue(name)}`}
      data-track-cover={audio?.id}
    >
      {coverUrl ? <img src={coverUrl} alt="" draggable={false} />
        : letters ? <svg viewBox="0 0 100 100" aria-hidden><text x="9" y="90">{letters}</text></svg>
          : <Icon name="music-note" />}
    </div>
  );
};

function getLetters(name: string) {
  const words = (name.match(/[\p{L}\p{N}]+/gu) || []) as string[];
  return (words.length > 1 ? words[0].charAt(0) + words[1].charAt(0) : words[0]?.slice(0, 2) || '').toUpperCase();
}

export default memo(TrackCover);
