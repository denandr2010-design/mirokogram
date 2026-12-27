import type { ChangeEvent } from 'react';
import {
  memo, useEffect, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiAudio } from '../../../api/types';
import type { IconName } from '../../../types/icons';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import { selectPlaybackItem, selectPlaybackMedia, selectPlaybackSource } from '../../../global/selectors/audioPlayer';
import * as playbackController from '../../../util/audioPlayback/playbackController';
import buildClassName from '../../../util/buildClassName';
import { validateFiles } from '../../../util/files';
import { debounce } from '../../../util/schedulers';
import { openSystemFilesDialog } from '../../../util/systemFilesDialog';
import { EXTERNAL_MARK, LIVE_MARK } from '../../../plugins/music/externalMedia';
import {
  addFiles, getProfileMusic, getUniqueTracks, loadChatMusic, loadFiles, type MusicSource, playTracks, QUEUE_PEER_ID,
  removeFile, searchTelegramMusic, type SharedOffset, shuffleTracks,
} from '../../../plugins/music/library';
import {
  countRadioPlay, getIsLiked, loadArchiveMusic, loadAudiusMusic, loadLikedMusic, loadRadio, toggleLike,
} from '../../../plugins/music/services';
import { getWaveState } from '../../../plugins/music/wave';
import usePlayback from './usePlayback';

import useForceUpdate from '../../../hooks/useForceUpdate';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Loading from '../../ui/Loading';
import MusicImport from './MusicImport';
import MusicLinks from './MusicLinks';
import MusicMiniPlayer from './MusicMiniPlayer';
import MusicTaste from './MusicTaste';
import MusicWave from './MusicWave';
import TrackCover from './TrackCover';
import TrackItem from './TrackItem';

import styles from './MusicPage.module.scss';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

type StateProps = {
  currentUserId?: string;
  currentAudioId?: string;
  currentPerformer?: string;
  isOwnQueue?: boolean;
  profileMusicCount?: number;
};

type Section = { title?: string; tracks: ApiAudio[] };

type Page = { sections: Section[]; nextOffset?: SharedOffset };

type Screen = MusicSource | 'yandex' | 'links' | 'taste';

const TITLES: Record<Screen, string> = {
  telegram: 'Из чатов',
  yandex: 'Яндекс Музыка',
  links: 'По ссылке',
  audius: 'Audius',
  archive: 'Архив',
  radio: 'Радио',
  files: 'Мои файлы',
  taste: 'Мой вкус',
};
const SERVICES: [screen: Screen, icon: IconName, hint: string][] = [
  ['yandex', 'heart-outline', 'Перенести свои треки'],
  ['files', 'folder', 'Песни с телефона, играют без сети'],
  ['radio', 'voice-chat', 'Станции со всего мира'],
  ['audius', 'music-note', 'Новое от независимых музыкантов'],
  ['archive', 'archive', 'Свободная музыка из Internet Archive'],
  ['links', 'link', 'Плееры других сервисов'],
];
const SHELF_LIMIT = 20;
const CHATS_LIMIT = 16;
const SCROLL_THRESHOLD = 600;
const SEARCH_DELAY = 450;
const AUDIO_ACCEPT = 'audio/*,.mp3,.m4a,.flac,.wav,.ogg,.aac';

// Kept between visits, so the tab opens at once
const pages = new Map<string, Page>();
const runDebounced = debounce((callback: NoneToVoidFunction) => callback(), SEARCH_DELAY, false);

const MusicPage = ({
  isActive, currentUserId, currentAudioId, currentPerformer, isOwnQueue, profileMusicCount, onReset,
}: OwnProps & StateProps) => {
  const { loadSavedMusic, showNotification } = getActions();

  const forceUpdate = useForceUpdate();
  const [screen, setScreen] = useState<Screen>();
  const [inputValue, setInputValue] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState(false);
  const isLoadingMoreRef = useRef(false);
  const requestRef = useRef('');
  const scrollRef = useRef<HTMLDivElement>();
  const inputRef = useRef<HTMLInputElement>();
  const { isPlaying } = usePlayback(!isActive);

  const source = getSource(screen);
  const pageKey = `${source}:${query}`;
  const page = pages.get(pageKey);

  useHistoryBack({ isActive, onBack: onReset });
  useHistoryBack({ isActive: isActive && Boolean(screen), onBack: () => setScreen(undefined) });

  useEffect(() => {
    if (isActive && currentUserId && profileMusicCount === undefined) loadSavedMusic({ userId: currentUserId });
  }, [isActive, currentUserId, profileMusicCount]);

  const load = useLastCallback(async () => {
    if (!source) return;
    requestRef.current = pageKey;
    setError(undefined);
    if (!pages.has(pageKey)) setIsLoading(true);
    try {
      pages.set(pageKey, await loadPage(source, query));
    } catch (err) {
      if (requestRef.current === pageKey) setError(err instanceof Error ? err.message : 'Не получилось загрузить');
    }
    if (requestRef.current === pageKey) setIsLoading(false);
    forceUpdate();
  });

  useEffect(() => {
    if (isActive && source) void load();
  }, [isActive, source, pageKey, load]);

  const open = useLastCallback((next?: Screen) => {
    setInputValue('');
    setQuery('');
    setScreen(next);
    requestMutation(() => {
      scrollRef.current?.scrollTo(0, 0);
    });
  });

  const handleSearch = useLastCallback(() => {
    open('telegram');
    // The keyboard of the phone opens only right within the tap, so the field is never quite gone
    inputRef.current?.focus();
  });

  const handleInput = useLastCallback((e: ChangeEvent<HTMLInputElement>) => {
    const { value } = e.currentTarget;
    setInputValue(value);
    runDebounced(() => setQuery(value.trim()));
  });

  const handleClear = useLastCallback(() => {
    setInputValue('');
    setQuery('');
  });

  const handleScroll = useLastCallback(async (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
    const current = pages.get(pageKey);
    if (!screen || !current?.nextOffset || isLoadingMoreRef.current) return;
    if (scrollHeight - scrollTop - clientHeight > SCROLL_THRESHOLD) return;
    isLoadingMoreRef.current = true;
    try {
      const { tracks, nextOffset } = await loadChatMusic(query, current.nextOffset);
      const last = current.sections[current.sections.length - 1];
      pages.set(pageKey, {
        sections: [
          ...current.sections.slice(0, -1), { ...last, tracks: getUniqueTracks([...last.tracks, ...tracks]) },
        ],
        nextOffset,
      });
      forceUpdate();
    } catch {
      // Tried again on the next scroll
    } finally {
      isLoadingMoreRef.current = false;
    }
  });

  const sections = (page?.sections || []).filter(({ tracks }) => tracks.length);
  const profileTracks = !screen && profileMusicCount ? getProfileMusic().slice(0, SHELF_LIMIT) : [];
  const isWave = getWaveState().isOn;
  const allTracks = getUniqueTracks(sections.flatMap(({ tracks }) => tracks));

  const play = useLastCallback((tracks: ApiAudio[], id: string) => {
    if (isOwnQueue && !isWave && id === currentAudioId) {
      playbackController.togglePlayPause();
      return;
    }
    playTracks(tracks, id);
    countRadioPlay(id);
  });

  const handlePlay = useLastCallback((id: string) => play(allTracks, id));
  const handleProfilePlay = useLastCallback((id: string) => play(getProfileMusic(), id));

  const handleShuffle = useLastCallback(() => {
    const tracks = shuffleTracks(allTracks);
    playTracks(tracks);
    countRadioPlay(tracks[0].id);
  });

  const handleAction = useLastCallback(async (id: string) => {
    if (source === 'files') {
      await removeFile(id);
      pages.set(pageKey, await loadPage(source, query));
    } else {
      await toggleLike(id);
      pages.delete(`${source}:`);
      await load();
    }
    forceUpdate();
  });

  const handleAddFiles = useLastCallback(() => {
    openSystemFilesDialog(AUDIO_ACCEPT, async (e) => {
      const files = validateFiles((e.target as HTMLInputElement).files);
      if (!files?.length) return;
      setIsLoading(true);
      const count = await addFiles(files).catch(() => 0);
      showNotification({
        message: count ? `Добавлено треков: ${count}` : 'Файлы не сохранились: на телефоне мало места',
      });
      await load();
      setIsLoading(false);
    });
  });

  function renderTrack(audio: ApiAudio) {
    return (
      <TrackItem
        key={audio.id}
        audio={audio}
        isCurrent={audio.id === currentAudioId}
        isPlaying={isPlaying}
        actionIcon={source && getActionIcon(source, audio.id)}
        actionTitle={source === 'files' ? 'Удалить' : 'Нравится'}
        isActionActive={getIsLiked(audio.id)}
        onPlay={handlePlay}
        onAction={handleAction}
      />
    );
  }

  function renderHome() {
    return (
      <>
        <header className={styles.header}>
          <h1 className={styles.heading}>Музыка</h1>
          <button type="button" className={styles.round} aria-label="Найти музыку" onClick={handleSearch}>
            <Icon name="search" />
          </button>
        </header>
        <MusicWave isPlaying={isPlaying} performer={currentPerformer} onTasteOpen={() => open('taste')} />

        {Boolean(profileTracks.length) && (
          <>
            <h2 className={styles.sectionTitle}>В моём профиле</h2>
            <div className={styles.shelf}>
              {profileTracks.map((audio) => (
                <button
                  key={audio.id}
                  type="button"
                  className={styles.card}
                  onClick={() => handleProfilePlay(audio.id)}
                >
                  <TrackCover audio={audio} className={styles.cardCover} />
                  <span>{audio.title || audio.fileName}</span>
                  <small>{audio.performer}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {Boolean(allTracks.length) && (
          <>
            <button type="button" className={styles.sectionTitle} onClick={() => open('telegram')}>
              Из чатов
              <Icon name="next" />
            </button>
            <div className={styles.columns}>{allTracks.slice(0, CHATS_LIMIT).map(renderTrack)}</div>
          </>
        )}

        <h2 className={styles.sectionTitle}>Ещё музыка</h2>
        {SERVICES.map(([key, icon, hint]) => (
          <button key={key} type="button" className={styles.row} onClick={() => open(key)}>
            <Icon name={icon} />
            <span className={styles.rowText}>
              <span className={styles.rowTitle}>{TITLES[key]}</span>
              <small>{hint}</small>
            </span>
            <Icon name="next" className={styles.chevron} />
          </button>
        ))}
      </>
    );
  }

  function renderTracks() {
    return (
      <>
        {!query && Boolean(allTracks.length) && (
          <div className={styles.buttons}>
            <button type="button" className={buildClassName(styles.button, styles.primary)} onClick={handleShuffle}>
              {source === 'radio' ? 'Случайная станция' : 'Вперемешку'}
            </button>
            {source === 'files' && (
              <button type="button" className={styles.button} onClick={handleAddFiles}>Добавить файлы</button>
            )}
          </div>
        )}
        {sections.map(({ title, tracks }) => (
          <div key={title}>
            {title && <h2 className={styles.sectionTitle}>{title}</h2>}
            {tracks.map(renderTrack)}
          </div>
        ))}
        {isLoading && !sections.length && <div className={styles.loading}><Loading /></div>}
        {error && <div className={styles.empty}>{error}</div>}
        {!isLoading && !error && page && !allTracks.length && (
          <div className={styles.empty}>
            {query ? 'Ничего не нашлось' : source === 'files'
              ? 'Здесь будут твои песни. Они хранятся только на этом телефоне.' : 'Музыки пока нет'}
            {source === 'files' && !query && (
              <button type="button" className={buildClassName(styles.button, styles.primary)} onClick={handleAddFiles}>
                Добавить файлы
              </button>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <div className={styles.root}>
      <div ref={scrollRef} className={buildClassName(styles.scroll, 'custom-scroll')} onScroll={handleScroll}>
        {screen ? (
          <header className={styles.header}>
            <button type="button" className={styles.round} aria-label="Назад" onClick={() => open()}>
              <Icon name="previous" />
            </button>
            <h1 className={styles.screenTitle}>{query && screen === 'telegram' ? 'Поиск' : TITLES[screen]}</h1>
          </header>
        ) : renderHome()}
        <div className={buildClassName(styles.search, !(screen && source) && styles.hidden)}>
          <Icon name="search" />
          <input
            ref={inputRef}
            value={inputValue}
            placeholder={screen === 'radio' ? 'Станция или жанр' : 'Трек или исполнитель'}
            enterKeyHint="search"
            onChange={handleInput}
          />
          {inputValue && (
            <button type="button" aria-label="Очистить" onClick={handleClear}><Icon name="close" /></button>
          )}
        </div>
        {screen === 'yandex' && <MusicImport />}
        {screen === 'links' && <MusicLinks />}
        {screen === 'taste' && <MusicTaste />}
        {screen && source && renderTracks()}
      </div>
      <MusicMiniPlayer />
    </div>
  );
};

/** The home shows the music of the chats too */
function getSource(screen?: Screen): MusicSource | undefined {
  if (!screen) return 'telegram';
  return screen === 'yandex' || screen === 'links' || screen === 'taste' ? undefined : screen;
}

function getActionIcon(source: MusicSource, id: string) {
  if (source === 'files') return 'delete' as const;
  if (source !== 'telegram') return getIsLiked(id) ? 'heart' as const : 'heart-outline' as const;
  return undefined;
}

async function loadPage(source: MusicSource, query: string): Promise<Page> {
  if (source === 'files') {
    const needle = query.toLowerCase();
    const files = await loadFiles();
    const tracks = files.filter(({ performer, title }) => `${performer} ${title}`.toLowerCase().includes(needle));
    return { sections: [{ tracks }] };
  }

  if (source === 'radio') {
    const [found, liked] = await Promise.all([loadRadio(query), loadLikedMusic(LIVE_MARK)]);
    return { sections: query ? found : [{ title: 'Мне нравится', tracks: liked }, ...found] };
  }

  if (source === 'archive') {
    const [found, liked] = await Promise.all([loadArchiveMusic(query), loadLikedMusic(`${EXTERNAL_MARK}i-`)]);
    return {
      sections: query ? [{ tracks: found }] : [
        { title: 'Мне нравится', tracks: liked }, { title: 'Случайные альбомы', tracks: found },
      ],
    };
  }

  if (source === 'audius') {
    const [found, liked] = await Promise.all([loadAudiusMusic(query), loadLikedMusic(`${EXTERNAL_MARK}a-`)]);
    return {
      sections: query ? [{ tracks: found }] : [
        { title: 'Мне нравится', tracks: liked }, { title: 'Популярное', tracks: found },
      ],
    };
  }

  const [shared, everywhere] = await Promise.all([
    loadChatMusic(query), query ? searchTelegramMusic(query).catch(() => []) : [],
  ]);
  return {
    sections: [
      { title: 'Во всём Telegram', tracks: everywhere },
      { title: query && 'Из чатов', tracks: shared.tracks },
    ],
    nextOffset: shared.nextOffset,
  };
}

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const { currentUserId } = global;
    const source = selectPlaybackSource(global);
    const media = selectPlaybackMedia(global, selectPlaybackItem(global));
    return {
      currentUserId,
      currentAudioId: media?.id,
      currentPerformer: media?.mediaType === 'audio' ? media.performer : undefined,
      isOwnQueue: source?.type === 'savedMusic' && source.peerId === QUEUE_PEER_ID,
      profileMusicCount: currentUserId ? global.users.savedMusicByPeerId[currentUserId]?.ids.length : undefined,
    };
  },
)(MusicPage));
