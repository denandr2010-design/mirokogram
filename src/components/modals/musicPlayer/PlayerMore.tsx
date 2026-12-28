import { memo, useEffect, useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiAudio } from '../../../api/types';

import { getFallbackHue } from '../../../plugins/music/coverColor';
import { findByArtist } from '../../../plugins/music/finder';
import { getIsForWave } from '../../../plugins/music/junk';
import { getUniqueTracks, playTracks } from '../../../plugins/music/library';
import { getTrackKey, splitArtists } from '../../../plugins/music/taste';
import { startWave } from '../../../plugins/music/wave';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import TrackItem from '../../left/music/TrackItem';

import styles from './MusicPlayer.module.scss';

type OwnProps = {
  audio: ApiAudio;
  isOpen: boolean;
};

const TRACKS_LIMIT = 5;
// Tracks that are only leafed through aren't worth a search
const LOAD_DELAY = 1200;

const PlayerMore = ({ audio, isOpen }: OwnProps) => {
  const { showNotification } = getActions();
  const [artist] = splitArtists(audio.performer);
  const [found, setFound] = useState<{ artist: string; tracks: ApiAudio[] }>();
  const [isStarting, setIsStarting] = useState(false);

  const isLoaded = found?.artist === artist;
  useEffect(() => {
    if (!isOpen || !artist || isLoaded) return undefined;
    let isGone = false;
    const timeout = window.setTimeout(async () => {
      const tracks = await findByArtist(artist).catch(() => []);
      if (!isGone) setFound({ artist, tracks: getUniqueTracks(tracks).filter(getIsForWave) });
    }, LOAD_DELAY);
    return () => {
      isGone = true;
      window.clearTimeout(timeout);
    };
  }, [isOpen, artist, isLoaded]);

  const handleWave = useLastCallback(async () => {
    if (isStarting) return;
    setIsStarting(true);
    const isStarted = await startWave({ kind: 'style', artist }).catch(() => false);
    setIsStarting(false);
    if (!isStarted) showNotification({ message: `Не нашлось музыки: ${artist}` });
  });

  const currentKey = getTrackKey(audio);
  const tracks = isLoaded ? found.tracks.filter((track) => getTrackKey(track) !== currentKey) : [];

  if (!artist) return undefined;

  return (
    <>
      <button type="button" className={styles.wave} style={`--hue: ${getFallbackHue(artist)}`} onClick={handleWave}>
        <Icon name="play" />
        <span>
          <small>{isStarting ? 'Подбираю треки…' : 'Волна в стиле'}</small>
          {artist}
        </span>
      </button>
      {Boolean(tracks.length) && (
        <div className={styles.queue}>
          <h2 className={styles.queueTitle}>Ещё от исполнителя</h2>
          {tracks.slice(0, TRACKS_LIMIT).map((track) => (
            <TrackItem key={track.id} audio={track} onPlay={(id) => playTracks(tracks, id)} />
          ))}
        </div>
      )}
    </>
  );
};

export default memo(PlayerMore);
