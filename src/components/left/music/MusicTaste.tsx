import type { ChangeEvent, FormEvent } from 'react';
import { memo, useEffect, useState } from '../../../lib/teact/teact';

import { getFallbackHue } from '../../../plugins/music/coverColor';
import {
  getTopArtists, learn, loadTaste, removeArtist, subscribeToTaste, TASTE_POINTS,
} from '../../../plugins/music/taste';

import useForceUpdate from '../../../hooks/useForceUpdate';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';

import styles from './MusicPage.module.scss';

const ARTISTS_LIMIT = 60;

const MusicTaste = () => {
  const forceUpdate = useForceUpdate();
  const [name, setName] = useState('');

  useEffect(() => {
    void loadTaste().then(forceUpdate);
    return subscribeToTaste(forceUpdate);
  }, [forceUpdate]);

  const handleAdd = useLastCallback((e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const input = e.currentTarget.querySelector('input')!;
    const value = input.value.trim();
    if (!value) return;
    learn(value, TASTE_POINTS.added);
    input.value = '';
    setName('');
  });

  const artists = getTopArtists(ARTISTS_LIMIT);
  const topScore = artists[0]?.score;

  return (
    <>
      <form className={styles.search} onSubmit={handleAdd}>
        <Icon name="add" />
        <input
          value={name}
          placeholder="Любимый исполнитель"
          enterKeyHint="done"
          onChange={(e: ChangeEvent<HTMLInputElement>) => setName(e.currentTarget.value)}
        />
        {name.trim() && <button type="submit" aria-label="Добавить"><Icon name="check" /></button>}
      </form>
      <p className={styles.hint}>
        Дослушал трек, исполнитель поднялся. Быстро переключил, опустился. Всё хранится только на этом телефоне.
      </p>
      {artists.map((artist) => (
        <div key={artist.name} className={styles.artist}>
          <span className={styles.artistText}>
            <span>{artist.name}</span>
            <i style={`--share: ${artist.score / topScore}; --hue: ${getFallbackHue(artist.name)}`} />
          </span>
          <button type="button" aria-label={`Убрать: ${artist.name}`} onClick={() => removeArtist(artist.name)}>
            <Icon name="close" />
          </button>
        </div>
      ))}
    </>
  );
};

export default memo(MusicTaste);
