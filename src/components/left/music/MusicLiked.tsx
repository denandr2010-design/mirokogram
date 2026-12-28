import { memo } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiAudio } from '../../../api/types';
import type { IconName } from '../../../types/icons';
import type { MusicScreen } from './MusicPage';

import { getProfileMusic } from '../../../plugins/music/library';
import { buildLikedAudio, getLikes } from '../../../plugins/music/likes';
import { openMusicSection } from '../../../plugins/music/section';
import { getTaste, getTopArtists, getTrackKey } from '../../../plugins/music/taste';
import { startWave } from '../../../plugins/music/wave';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import ArtistFace from './ArtistFace';
import LikedBanner from './LikedBanner';
import TrackCover from './TrackCover';
import TrackItem from './TrackItem';

import styles from './MusicPage.module.scss';

type OwnProps = {
  isPlaying?: boolean;
  currentAudio?: ApiAudio;
  chatTracks?: ApiAudio[];
  onOpen: (screen: MusicScreen) => void;
  onSearch: NoneToVoidFunction;
  onPlay: (tracks: ApiAudio[], id: string) => void;
  onLikedPlay: (id: string) => void;
};

const SERVICES: [screen: MusicScreen, icon: IconName, title: string, hint: string][] = [
  ['yandex', 'heart-outline', 'Яндекс Музыка', 'Перенести свои треки'],
  ['files', 'folder', 'Мои файлы', 'Песни с телефона, играют без сети'],
  ['radio', 'voice-chat', 'Радио', 'Станции со всего мира'],
  ['audius', 'music-note', 'Audius', 'Новое от независимых музыкантов'],
  ['archive', 'archive', 'Архив', 'Свободная музыка из Internet Archive'],
  ['links', 'link', 'По ссылке', 'Плееры других сервисов'],
];
const LIKED_LIMIT = 15;
const SHELF_LIMIT = 20;
const CHATS_LIMIT = 15;
const ARTISTS_LIMIT = 12;

const MusicLiked = ({
  isPlaying, currentAudio, chatTracks, onOpen, onSearch, onPlay, onLikedPlay,
}: OwnProps) => {
  const { showNotification } = getActions();

  const likes = getLikes();
  const artists = getTopArtists(ARTISTS_LIMIT);
  const profileTracks = getProfileMusic().slice(0, SHELF_LIMIT);
  const importedCount = getTaste().songs.length;
  const currentKey = currentAudio && getTrackKey(currentAudio);

  const handleArtistClick = useLastCallback((name: string) => {
    openMusicSection('wave');
    void startWave({ kind: 'style', artist: name }).catch(() => false).then((isStarted) => {
      if (!isStarted) showNotification({ message: `Не нашлось музыки: ${name}` });
    });
  });

  function renderTrack(audio: ApiAudio, handlePlay: (id: string) => void) {
    return (
      <TrackItem
        key={audio.id}
        audio={audio}
        isCurrent={getTrackKey(audio) === currentKey}
        isPlaying={isPlaying}
        onPlay={handlePlay}
      />
    );
  }

  return (
    <div className={`${styles.scroll} custom-scroll`}>
      <header className={styles.header}>
        <h1 className={styles.heading}>Понравившиеся</h1>
        <button type="button" className={styles.round} aria-label="Найти музыку" onClick={onSearch}>
          <Icon name="search" />
        </button>
      </header>
      <LikedBanner isPlaying={isPlaying} performer={currentAudio?.performer} />

      <button type="button" className={styles.sectionTitle} onClick={() => onOpen('liked')}>
        Мне нравится
        {Boolean(likes.length) && <span className={styles.count}>{likes.length}</span>}
        <Icon name="next" />
      </button>
      {likes.length ? (
        <div className={styles.columns}>
          {likes.slice(0, LIKED_LIMIT).map((track) => renderTrack(buildLikedAudio(track), onLikedPlay))}
        </div>
      ) : (
        <p className={styles.hint}>
          Нажми сердечко на любом треке: из волны, чатов или сервисов. Он появится здесь, а волна запомнит исполнителя.
        </p>
      )}

      {Boolean(artists.length) && (
        <>
          <button type="button" className={styles.sectionTitle} onClick={() => onOpen('taste')}>
            Любимые исполнители
            <Icon name="next" />
          </button>
          <div className={styles.shelf}>
            {artists.map(({ name }, index) => (
              <button key={name} type="button" className={styles.face} onClick={() => handleArtistClick(name)}>
                <ArtistFace name={name} />
                <span>{name}</span>
                <small>{index + 1}</small>
              </button>
            ))}
          </div>
        </>
      )}

      {Boolean(profileTracks.length) && (
        <>
          <h2 className={styles.sectionTitle}>В моём профиле</h2>
          <div className={styles.shelf}>
            {profileTracks.map((audio) => (
              <button
                key={audio.id}
                type="button"
                className={styles.card}
                onClick={() => onPlay(getProfileMusic(), audio.id)}
              >
                <TrackCover audio={audio} className={styles.cardCover} />
                <span>{audio.title || audio.fileName}</span>
                <small>{audio.performer}</small>
              </button>
            ))}
          </div>
        </>
      )}

      {Boolean(chatTracks?.length) && (
        <>
          <button type="button" className={styles.sectionTitle} onClick={() => onOpen('telegram')}>
            Из чатов
            <Icon name="next" />
          </button>
          <div className={styles.columns}>
            {chatTracks.slice(0, CHATS_LIMIT).map((audio) => renderTrack(audio, (id) => onPlay(chatTracks, id)))}
          </div>
        </>
      )}

      <h2 className={styles.sectionTitle}>Ещё музыка</h2>
      {SERVICES.map(([key, icon, title, hint]) => (
        <button key={key} type="button" className={styles.row} onClick={() => onOpen(key)}>
          <Icon name={icon} />
          <span className={styles.rowText}>
            <span className={styles.rowTitle}>{title}</span>
            <small>{key === 'yandex' && importedCount ? `Перенесено треков: ${importedCount}` : hint}</small>
          </span>
          <Icon name="next" className={styles.chevron} />
        </button>
      ))}
    </div>
  );
};

export default memo(MusicLiked);
