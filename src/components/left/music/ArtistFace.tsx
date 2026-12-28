import type { ApiAudio } from '../../../api/types';

import buildClassName from '../../../util/buildClassName';
import { findKnownTrack } from '../../../plugins/music/knownTracks';
import { buildLikedAudio, getLikes } from '../../../plugins/music/likes';
import { getMainArtist, normalize } from '../../../plugins/music/taste';

import TrackCover from './TrackCover';

import styles from './ArtistFace.module.scss';

type OwnProps = {
  name: string;
  className?: string;
};

// Nobody gives out photos of artists for free, so the cover of a track stands for one. Drawn anew with its page, as the
// tracks come later
const ArtistFace = ({ name, className }: OwnProps) => {
  return <TrackCover audio={findTrack(name)} className={buildClassName(styles.root, className)} />;
};

function findTrack(name: string): ApiAudio {
  const key = normalize(name);
  const like = getLikes().find((track) => getMainArtist(track.performer) === key && (track.cover || track.coverUrl));
  if (like) return buildLikedAudio(like);
  return findKnownTrack((track) => (
    Boolean(track.thumbnailSizes?.length) && getMainArtist(track.performer) === key
  )) || {
    mediaType: 'audio', id: key, size: 0, mimeType: '', fileName: name, performer: name, duration: 0,
  };
}

export default ArtistFace;
