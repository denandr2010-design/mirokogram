import type { ChangeEvent } from 'react';
import {
  memo, useEffect, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiAudio } from '../../../api/types';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import { selectCurrentMessageList, selectTabState } from '../../../global/selectors';
import { selectPlaybackItem, selectPlaybackMedia, selectPlaybackSource } from '../../../global/selectors/audioPlayer';
import * as playbackController from '../../../util/audioPlayback/playbackController';
import { IS_TOUCH_ENV } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { captureEvents, getIsBackSwipe, SwipeDirection } from '../../../util/captureEvents';
import { validateFiles } from '../../../util/files';
import { debounce } from '../../../util/schedulers';
import { openSystemFilesDialog } from '../../../util/systemFilesDialog';
import { getIsFeatureOn } from '../../../plugins/features';
import { EXTERNAL_MARK, LIVE_MARK } from '../../../plugins/music/externalMedia';
import {
  addFiles, getUniqueTracks, loadChatMusic, loadFiles, type MusicSource, playTracks, QUEUE_PEER_ID, removeFile,
  searchTelegramMusic, type SharedOffset, shuffleTracks,
} from '../../../plugins/music/library';
import {
  buildLikedAudio, getIsLiked, getLikes, loadLikes, toggleLike,
} from '../../../plugins/music/likes';
import { getMusicSection, openMusicSection, subscribeToMusicSection } from '../../../plugins/music/section';
import {
  countRadioPlay, loadArchiveMusic, loadAudiusMusic, loadRadio,
} from '../../../plugins/music/services';
import { getTrackKey } from '../../../plugins/music/taste';
import { getWaveState, playLikes } from '../../../plugins/music/wave';
import useMusicState from './useMusicState';
import usePlayback from './usePlayback';

import useAppLayout from '../../../hooks/useAppLayout';
import useForceUpdate from '../../../hooks/useForceUpdate';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Loading from '../../ui/Loading';
import MusicImport from './MusicImport';
import MusicLiked from './MusicLiked';
import MusicLinks from './MusicLinks';
import MusicMiniPlayer from './MusicMiniPlayer';
import MusicTaste from './MusicTaste';
import MusicWave from './MusicWave';
import TrackItem from './TrackItem';

import styles from './MusicPage.module.scss';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

type StateProps = {
  currentUserId?: string;
  currentAudio?: ApiAudio;
  isOwnQueue?: boolean;
  profileMusicCount?: number;
  isCovered?: boolean;
};

type Section = { title?: string; tracks: ApiAudio[] };

type Page = { sections: Section[]; nextOffset?: SharedOffset; hiddenCount?: number };

export type MusicScreen = MusicSource | 'liked' | 'yandex' | 'links' | 'taste';

const TITLES: Record<MusicScreen, string> = {
  liked: 'Мне нравится',
  telegram: 'Из чатов',
  yandex: 'Яндекс Музыка',
  links: 'По ссылке',
  audius: 'Audius',
  archive: 'Архив',
  radio: 'Радио',
  files: 'Мои файлы',
  taste: 'Мой вкус',
};
const LIKED_SLICE = 60;
const SCROLL_THRESHOLD = 600;
const SEARCH_DELAY = 450;
const AUDIO_ACCEPT = 'audio/*,.mp3,.m4a,.flac,.wav,.ogg,.aac';

// Kept between visits, so the tab opens at once
const pages = new Map<string, Page>();
const runDebounced = debounce((callback: NoneToVoidFunction) => callback(), SEARCH_DELAY, false);

const MusicPage = ({
  isActive, currentUserId, currentAudio, isOwnQueue, profileMusicCount, isCovered, onReset,
}: OwnProps & StateProps) => {
  const { loadSavedMusic, showNotification } = getActions();

  const forceUpdate = useForceUpdate();
  const { isMobile } = useAppLayout();
  const [section, setSection] = useState(getMusicSection);
  const [screen, setScreen] = useState<MusicScreen>();
  const [isJunkShown, setIsJunkShown] = useState(false);
  const [likedLimit, setLikedLimit] = useState(LIKED_SLICE);
  const [inputValue, setInputValue] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState(false);
  const isLoadingMoreRef = useRef(false);
  const requestRef = useRef('');
  const scrollRef = useRef<HTMLDivElement>();
  const inputRef = useRef<HTMLInputElement>();
  const listRef = useRef<HTMLDivElement>();
  useMusicState();
  const { isPlaying } = usePlayback(!isActive);
  const currentAudioId = currentAudio?.id;

  const source = getSource(screen);
  const pageKey = `${source}:${query}${isJunkShown ? ':all' : ''}`;
  const page = pages.get(pageKey);

  useHistoryBack({ isActive, onBack: onReset });
  useHistoryBack({ isActive: isActive && Boolean(screen), onBack: () => setScreen(undefined) });

  useEffect(() => subscribeToMusicSection(() => {
    setSection(getMusicSection());
    setScreen(undefined);
  }), []);

  // Lists of the music are closed by the swipe on their own, without leaving the music
  useEffect(() => {
    if (!screen || !IS_TOUCH_ENV) return undefined;
    return captureEvents(listRef.current!, {
      onSwipe: (e, direction, offsets) => {
        if (direction !== SwipeDirection.Right || !getIsBackSwipe(e, offsets)) return false;
        setScreen(undefined);
        return true;
      },
    });
  }, [screen]);

  useEffect(() => {
    if (isActive && currentUserId && profileMusicCount === undefined) loadSavedMusic({ userId: currentUserId });
  }, [isActive, currentUserId, profileMusicCount]);

  const load = useLastCallback(async () => {
    if (!source) return;
    requestRef.current = pageKey;
    setError(undefined);
    if (!pages.has(pageKey)) setIsLoading(true);
    try {
      pages.set(pageKey, await loadPage(source, query, isJunkShown));
    } catch (err) {
      if (requestRef.current === pageKey) setError(err instanceof Error ? err.message : 'Не получилось загрузить');
    }
    if (requestRef.current === pageKey) setIsLoading(false);
    forceUpdate();
  });

  useEffect(() => {
    if (isActive && source) void load();
  }, [isActive, source, pageKey, load]);

  const open = useLastCallback((next?: MusicScreen) => {
    setInputValue('');
    setQuery('');
    setIsJunkShown(false);
    setLikedLimit(LIKED_SLICE);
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
    if (scrollHeight - scrollTop - clientHeight > SCROLL_THRESHOLD) return;
    if (screen === 'liked') setLikedLimit((limit) => (limit < getLikes().length ? limit + LIKED_SLICE : limit));
    if (!screen || !current?.nextOffset || isLoadingMoreRef.current) return;
    isLoadingMoreRef.current = true;
    try {
      const { tracks, nextOffset, hiddenCount } = await loadChatMusic(
        query, current.nextOffset, isJunkShown || undefined,
      );
      const last = current.sections[current.sections.length - 1];
      pages.set(pageKey, {
        sections: [
          ...current.sections.slice(0, -1), { ...last, tracks: getUniqueTracks([...last.tracks, ...tracks]) },
        ],
        nextOffset,
        hiddenCount: (current.hiddenCount || 0) + hiddenCount,
      });
      forceUpdate();
    } catch {
      // Tried again on the next scroll
    } finally {
      isLoadingMoreRef.current = false;
    }
  });

  const sections = (page?.sections || []).filter(({ tracks }) => tracks.length);
  const likes = getLikes();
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

  const handleLikedPlay = useLastCallback((id: string) => {
    const index = likes.findIndex((track) => track.id === id);
    if (currentAudio && getTrackKey(currentAudio) === getTrackKey(buildLikedAudio(likes[index]))) {
      playbackController.togglePlayPause();
      return;
    }
    void playLikes(likes.slice(index)).catch(() => false).then((isStarted) => {
      if (!isStarted) showNotification({ message: 'Этот трек сейчас не находится' });
    });
  });

  const handleLikedShuffle = useLastCallback(() => {
    void playLikes(shuffleTracks(likes)).catch(() => undefined);
  });

  const handleUnlike = useLastCallback((id: string) => {
    const track = likes.find((current) => current.id === id);
    if (track) void toggleLike(buildLikedAudio(track));
  });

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
      const track = allTracks.find((audio) => audio.id === id);
      if (!track) return;
      await toggleLike(track, getCoverUrl(id));
      // Lists of the services begin with what is liked there
      if (source !== 'telegram') {
        pages.delete(`${source}:`);
        await load();
      }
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
        actionIcon={source && getActionIcon(source, audio)}
        actionTitle={source === 'files' ? 'Удалить' : 'Нравится'}
        isActionActive={source !== 'files' && getIsLiked(audio)}
        onPlay={handlePlay}
        onAction={handleAction}
      />
    );
  }

  function renderLikes() {
    return (
      <>
        {Boolean(likes.length) && (
          <div className={styles.buttons}>
            <button
              type="button"
              className={buildClassName(styles.button, styles.primary)}
              onClick={handleLikedShuffle}
            >
              Вперемешку
            </button>
          </div>
        )}
        {likes.slice(0, likedLimit).map((track) => {
          const audio = buildLikedAudio(track);
          return (
            <TrackItem
              key={track.id}
              audio={audio}
              isCurrent={Boolean(currentAudio) && getTrackKey(currentAudio) === getTrackKey(audio)}
              isPlaying={isPlaying}
              actionIcon="heart"
              actionTitle="Нравится"
              isActionActive
              onPlay={handleLikedPlay}
              onAction={handleUnlike}
            />
          );
        })}
        {!likes.length && <div className={styles.empty}>Поставь сердечко треку, и он появится здесь</div>}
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
        {source === 'telegram' && !query && Boolean(page?.hiddenCount || isJunkShown) && (
          <button type="button" className={styles.junk} onClick={() => setIsJunkShown(!isJunkShown)}>
            {isJunkShown ? 'Спрятать рингтоны, звуки и обрывки'
              : `Спрятано рингтонов, звуков и обрывков: ${page!.hiddenCount}. Показать`}
          </button>
        )}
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

  const isWaveShown = !screen && section === 'wave';
  const isLikedShown = !screen && section === 'liked';

  return (
    <div className={buildClassName(styles.root, Boolean(screen) && 'no-swipe-back')}>
      <div className={buildClassName(styles.layer, styles.wave, !isWaveShown && styles.away)}>
        <MusicWave
          isActive={isActive && isWaveShown && !(isMobile && isCovered)}
          onTasteOpen={() => open('taste')}
          onSearch={handleSearch}
        />
      </div>
      <div className={buildClassName(styles.layer, !isLikedShown && styles.away)}>
        <MusicLiked
          isPlaying={isPlaying}
          currentAudio={currentAudio}
          chatTracks={screen ? undefined : allTracks}
          onOpen={open}
          onSearch={handleSearch}
          onPlay={play}
          onLikedPlay={handleLikedPlay}
        />
      </div>
      <div ref={listRef} className={buildClassName(styles.layer, styles.list, !screen && styles.closed)}>
        <div ref={scrollRef} className={buildClassName(styles.scroll, 'custom-scroll')} onScroll={handleScroll}>
          {screen && (
            <header className={styles.header}>
              <button type="button" className={styles.round} aria-label="Назад" onClick={() => open()}>
                <Icon name="previous" />
              </button>
              <h1 className={styles.screenTitle}>{query && screen === 'telegram' ? 'Поиск' : TITLES[screen]}</h1>
            </header>
          )}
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
          {screen === 'liked' && renderLikes()}
          {screen === 'yandex' && <MusicImport />}
          {screen === 'links' && <MusicLinks />}
          {screen === 'taste' && <MusicTaste />}
          {screen && source && renderTracks()}
        </div>
      </div>
      {!isWaveShown && <MusicMiniPlayer />}
      {!getIsFeatureOn('iosUi') && (
        <nav className={styles.sections}>
          <button type="button" aria-pressed={isWaveShown} onClick={() => openMusicSection('wave')}>Волна</button>
          <button type="button" aria-pressed={isLikedShown} onClick={() => openMusicSection('liked')}>
            Понравившиеся
          </button>
          <button type="button" onClick={onReset}>Выход</button>
        </nav>
      )}
    </div>
  );
};

/** The home shows the music of the chats too */
function getSource(screen?: MusicScreen): MusicSource | undefined {
  if (!screen) return 'telegram';
  return screen === 'liked' || screen === 'yandex' || screen === 'links' || screen === 'taste' ? undefined : screen;
}

function getActionIcon(source: MusicSource, audio: ApiAudio) {
  if (source === 'files') return 'delete' as const;
  return getIsLiked(audio) ? 'heart' as const : 'heart-outline' as const;
}

function getCoverUrl(id: string) {
  return document.querySelector<HTMLImageElement>(`[data-track-cover="${id}"] img`)?.src;
}

async function loadLikedMusic(prefix: string) {
  return (await loadLikes()).filter(({ id }) => id.startsWith(prefix)).map(buildLikedAudio);
}

async function loadPage(source: MusicSource, query: string, withJunk?: boolean): Promise<Page> {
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
    loadChatMusic(query, undefined, withJunk || undefined), query ? searchTelegramMusic(query).catch(() => []) : [],
  ]);
  return {
    sections: [
      { title: 'Во всём Telegram', tracks: everywhere },
      { title: query && 'Из чатов', tracks: shared.tracks },
    ],
    nextOffset: shared.nextOffset,
    hiddenCount: shared.hiddenCount,
  };
}

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const { currentUserId } = global;
    const source = selectPlaybackSource(global);
    const media = selectPlaybackMedia(global, selectPlaybackItem(global));
    return {
      currentUserId,
      currentAudio: media?.mediaType === 'audio' ? media : undefined,
      isOwnQueue: source?.type === 'savedMusic' && source.peerId === QUEUE_PEER_ID,
      profileMusicCount: currentUserId ? global.users.savedMusicByPeerId[currentUserId]?.ids.length : undefined,
      isCovered: Boolean(selectCurrentMessageList(global) || selectTabState(global).isAudioPlaylistModalOpen),
    };
  },
)(MusicPage));
