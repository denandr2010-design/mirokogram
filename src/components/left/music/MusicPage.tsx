import type { ChangeEvent } from 'react';
import {
  memo, useEffect, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { ApiAudio } from '../../../api/types';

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
import usePlayback from './usePlayback';

import useForceUpdate from '../../../hooks/useForceUpdate';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Loading from '../../ui/Loading';
import MusicLinks from './MusicLinks';
import MusicMiniPlayer from './MusicMiniPlayer';
import TrackItem from './TrackItem';

import styles from './MusicPage.module.scss';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

type StateProps = {
  currentUserId?: string;
  currentAudioId?: string;
  isOwnQueue?: boolean;
  profileMusicCount?: number;
};

type Section = { title?: string; tracks: ApiAudio[] };

type Page = { sections: Section[]; nextOffset?: SharedOffset };

const SOURCES: [source: MusicSource, title: string][] = [
  ['telegram', 'Telegram'], ['links', 'Яндекс и др.'], ['audius', 'Audius'], ['archive', 'Архив'], ['radio', 'Радио'],
  ['files', 'Мои файлы'],
];
const FLOW_HINTS: Record<MusicSource, string> = {
  telegram: 'Музыка из твоих чатов вперемешку',
  audius: 'Популярное сейчас, вперемешку',
  archive: 'Свободная музыка независимых лейблов',
  radio: 'Случайная станция',
  links: '',
  files: 'Твои треки вперемешку',
};
const SOURCE_KEY = 'mirokogram-music-source';
const SCROLL_THRESHOLD = 600;
const SEARCH_DELAY = 450;
const AUDIO_ACCEPT = 'audio/*,.mp3,.m4a,.flac,.wav,.ogg,.aac';

// Kept between visits, so the tab opens at once
const pages = new Map<string, Page>();
const runDebounced = debounce((callback: NoneToVoidFunction) => callback(), SEARCH_DELAY, false);

const MusicPage = ({
  isActive, currentUserId, currentAudioId, isOwnQueue, profileMusicCount, onReset,
}: OwnProps & StateProps) => {
  const { loadSavedMusic, showNotification } = getActions();

  const forceUpdate = useForceUpdate();
  const [source, setSource] = useState<MusicSource>(readSource);
  const [inputValue, setInputValue] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState(false);
  const isLoadingMoreRef = useRef(false);
  const requestRef = useRef('');
  const { isPlaying } = usePlayback(!isActive);

  const pageKey = `${source}:${query}`;
  const page = pages.get(pageKey);

  useHistoryBack({ isActive, onBack: onReset });

  useEffect(() => {
    if (isActive && currentUserId && profileMusicCount === undefined) loadSavedMusic({ userId: currentUserId });
  }, [isActive, currentUserId, profileMusicCount]);

  const load = useLastCallback(async () => {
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
    if (isActive) void load();
  }, [isActive, pageKey, load]);

  const handleSource = useLastCallback((next: MusicSource) => {
    setSource(next);
    try {
      localStorage.setItem(SOURCE_KEY, next);
    } catch {
      // The choice then lasts until the app is closed
    }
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
    if (!current?.nextOffset || isLoadingMoreRef.current) return;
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

  const sections = [
    ...(source === 'telegram' && !query && profileMusicCount
      ? [{ title: 'В моём профиле', tracks: getProfileMusic() }] : []),
    ...(page?.sections || []),
  ].filter(({ tracks }) => tracks.length);
  const allTracks = getUniqueTracks(sections.flatMap(({ tracks }) => tracks));

  const handlePlay = useLastCallback((id: string) => {
    if (isOwnQueue && id === currentAudioId) {
      playbackController.togglePlayPause();
      return;
    }
    playTracks(allTracks, id);
    countRadioPlay(id);
  });

  const handleFlow = useLastCallback(() => {
    if (!allTracks.length) {
      if (source === 'files') handleAddFiles();
      return;
    }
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

  return (
    <div className={styles.root}>
      <div className={buildClassName(styles.scroll, 'custom-scroll')} onScroll={handleScroll}>
        <h1 className={styles.heading}>Музыка</h1>
        <div className={styles.sources} role="tablist">
          {SOURCES.map(([key, title]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={key === source}
              className={buildClassName(styles.source, key === source && styles.selected)}
              onClick={() => handleSource(key)}
            >
              {title}
            </button>
          ))}
        </div>
        {source === 'links' ? <MusicLinks /> : (
          <div className={styles.search}>
            <Icon name="search" />
            <input value={inputValue} placeholder="Трек или исполнитель" enterKeyHint="search" onChange={handleInput} />
            {inputValue && (
              <button type="button" aria-label="Очистить" onClick={handleClear}><Icon name="close" /></button>
            )}
          </div>
        )}
        {!query && source !== 'links' && (
          <button
            type="button"
            className={buildClassName(styles.flow, isPlaying && styles.flowing)}
            onClick={handleFlow}
          >
            <span className={styles.blob} />
            <span className={styles.blob} />
            <span className={styles.blob} />
            <span className={styles.flowText}>
              <span className={styles.flowTitle}>Поток</span>
              <span className={styles.flowHint}>{FLOW_HINTS[source]}</span>
            </span>
            <span className={styles.flowPlay}><Icon name="play" /></span>
          </button>
        )}
        {source === 'files' && (
          <button type="button" className={styles.add} onClick={handleAddFiles}>
            <Icon name="add" />
            Добавить файлы с айфона
          </button>
        )}
        {sections.map(({ title, tracks }) => (
          <div key={title}>
            {title && <h2 className={styles.sectionTitle}>{title}</h2>}
            {tracks.map((audio) => (
              <TrackItem
                key={audio.id}
                audio={audio}
                isCurrent={audio.id === currentAudioId}
                isPlaying={isPlaying}
                actionIcon={getActionIcon(source, audio.id)}
                actionTitle={source === 'files' ? 'Удалить' : 'Нравится'}
                isActionActive={getIsLiked(audio.id)}
                onPlay={handlePlay}
                onAction={handleAction}
              />
            ))}
          </div>
        ))}
        {isLoading && !sections.length && <div className={styles.loading}><Loading /></div>}
        {error && <div className={styles.empty}>{error}</div>}
        {source !== 'links' && !isLoading && !error && page && !allTracks.length && (
          <div className={styles.empty}>
            {query ? 'Ничего не нашлось' : source === 'files'
              ? 'Здесь будут твои песни. Они хранятся только на этом телефоне.' : 'Музыки пока нет'}
          </div>
        )}
      </div>
      <MusicMiniPlayer />
    </div>
  );
};

function readSource(): MusicSource {
  try {
    const saved = localStorage.getItem(SOURCE_KEY);
    return SOURCES.some(([key]) => key === saved) ? saved as MusicSource : 'telegram';
  } catch {
    return 'telegram';
  }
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

  if (source === 'links') return { sections: [] };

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
      { title: 'Из чатов', tracks: shared.tracks },
    ],
    nextOffset: shared.nextOffset,
  };
}

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const { currentUserId } = global;
    const source = selectPlaybackSource(global);
    return {
      currentUserId,
      currentAudioId: selectPlaybackMedia(global, selectPlaybackItem(global))?.id,
      isOwnQueue: source?.type === 'savedMusic' && source.peerId === QUEUE_PEER_ID,
      profileMusicCount: currentUserId ? global.users.savedMusicByPeerId[currentUserId]?.ids.length : undefined,
    };
  },
)(MusicPage));
