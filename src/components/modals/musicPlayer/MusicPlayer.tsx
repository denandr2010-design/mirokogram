import {
  memo, useEffect, useMemo, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../../global';

import type { ApiAudio, ApiMessage } from '../../../api/types';
import type { OrderMode, PlaybackItemRef, PlaybackSource, PlaylistKey, RepeatMode } from '../../../types';
import { MAIN_THREAD_ID } from '../../../api/types';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import {
  makeTrackKeyFromItem, selectCanGoNext, selectCanGoPrev, selectNextTrackKey,
  selectPlaybackItem, selectPlaybackMedia, selectPlaybackMessage, selectPlaybackSource, selectPrevTrackKey,
} from '../../../global/selectors/audioPlayer';
import * as playbackController from '../../../util/audioPlayback/playbackController';
import buildClassName from '../../../util/buildClassName';
import { formatMediaDuration } from '../../../util/dates/duration';
import { getCoverColor } from '../../../plugins/music/coverColor';
import { getServiceTitle, isExternalAudio, isLiveAudio } from '../../../plugins/music/externalMedia';
import { rememberTrack } from '../../../plugins/music/knownTracks';
import { QUEUE_PEER_ID } from '../../../plugins/music/library';
import { getIsLiked, toggleLike } from '../../../plugins/music/likes';
import { type PlaylistTrack, selectFollowingTracks, selectPlaylistTrack } from '../../../plugins/music/playlist';
import { blockTrack, splitArtists } from '../../../plugins/music/taste';
import useTrackCover from '../../../plugins/music/useTrackCover';
import { getWaveState } from '../../../plugins/music/wave';
import useMusicState from '../../left/music/useMusicState';
import usePlayback from '../../left/music/usePlayback';

import useHistoryBack from '../../../hooks/useHistoryBack';
import useLastCallback from '../../../hooks/useLastCallback';
import useShowTransitionDeprecated from '../../../hooks/useShowTransitionDeprecated';

import Icon from '../../common/icons/Icon';
import TrackCover from '../../left/music/TrackCover';
import TrackItem from '../../left/music/TrackItem';
import PlayerSeekLine from '../../middle/panes/PlayerSeekLine';
import PlayerTime from '../../middle/panes/PlayerTime';
import Portal from '../../ui/Portal';
import LyricsView from './LyricsView';
import PlayerMore from './PlayerMore';

import styles from './MusicPlayer.module.scss';

type OwnProps = {
  isOpen: boolean;
};

type StateProps = {
  audio?: ApiAudio;
  message?: ApiMessage;
  source?: PlaybackSource;
  item?: PlaybackItemRef;
  prevKey?: PlaylistKey;
  nextKey?: PlaylistKey;
  canGoNext: boolean;
  canGoPrev: boolean;
  repeatMode: RepeatMode;
  orderMode: OrderMode;
  savedMusicById?: Record<string, true>;
};

const CLOSE_DURATION = 380;
const CLOSE_DISTANCE = 110;
const SWIPE_DISTANCE = 70;
const DIRECTION_SLOP = 8;
const SWITCH_DURATION = 280;
const RESTART_THRESHOLD = 5;
const QUEUE_LIMIT = 40;

const MusicPlayer = ({
  isOpen, audio, message, source, item, prevKey, nextKey, canGoNext, canGoPrev, repeatMode, orderMode,
  savedMusicById,
}: OwnProps & StateProps) => {
  const {
    closeAudioPlaylistModal, playNextTrack, playPreviousTrack, setAudioPlayerRepeatMode, setAudioPlayerOrderMode,
    openAudioPlayer, focusMessage, openForwardMenu, downloadMedia, toggleMusicInProfile, loadSavedMusicIds,
  } = getActions();

  const sheetRef = useRef<HTMLDivElement>();
  const reelRef = useRef<HTMLDivElement>();
  const isSwitchingRef = useRef(false);
  useMusicState();
  const [isLyricsOpen, setIsLyricsOpen] = useState(false);
  const [isLyricsExpanded, setIsLyricsExpanded] = useState(false);
  const [color, setColor] = useState('#241b3a');
  const coverUrl = useTrackCover(audio);
  const { isPlaying, duration: loadedDuration } = usePlayback(!isOpen);

  const { shouldRender, transitionClassNames } = useShowTransitionDeprecated(
    isOpen && Boolean(audio), undefined, undefined, false, undefined, CLOSE_DURATION,
  );

  useHistoryBack({ isActive: isOpen, onBack: closeAudioPlaylistModal });

  const isExternal = Boolean(audio && isExternalAudio(audio.id));

  useEffect(() => {
    if (isOpen && !isExternal) loadSavedMusicIds();
  }, [isOpen, isExternal]);

  useEffect(() => {
    if (!isOpen || !audio) return undefined;
    let isGone = false;
    void getCoverColor(coverUrl, splitArtists(audio.performer)[0] || audio.title || audio.fileName).then((value) => {
      if (!isGone) setColor(value);
    });
    return () => {
      isGone = true;
    };
  }, [isOpen, audio, coverUrl]);

  const following = isOpen ? selectFollowingTracks(getGlobal(), QUEUE_LIMIT) : [];
  const [prevTrack, nextTrack] = useMemo(() => {
    const global = getGlobal();
    return [selectPlaylistTrack(global, prevKey), selectPlaylistTrack(global, nextKey)];
  }, [prevKey, nextKey]);

  const duration = loadedDuration || audio?.duration || 0;

  const isWave = isOpen && getWaveState().isOn;

  const handleNext = useLastCallback(() => playNextTrack({}));

  const handleDislike = useLastCallback(() => {
    if (!audio) return;
    blockTrack(audio);
    playNextTrack({});
  });

  const handlePrevious = useLastCallback(() => playPreviousTrack());

  // The covers slide the way of the finger, and the tracks change once they are in place
  const switchTrack = useLastCallback((isForward: boolean) => {
    const reel = reelRef.current;
    const isRestart = !isForward && playbackController.getCurrentTime() > RESTART_THRESHOLD;
    if (!reel || isSwitchingRef.current) return;
    if (isRestart || !(isForward ? canGoNext : canGoPrev)) {
      requestMutation(() => {
        reel.style.transition = '';
        reel.style.transform = '';
      });
      if (isRestart) handlePrevious();
      return;
    }
    isSwitchingRef.current = true;
    requestMutation(() => {
      reel.style.transition = '';
      reel.style.transform = `translateX(${isForward ? '-' : ''}100vw)`;
    });
    window.setTimeout(() => {
      if (isForward) handleNext();
      else handlePrevious();
      requestMutation(() => {
        reel.style.transition = 'none';
        reel.style.transform = '';
        isSwitchingRef.current = false;
      });
    }, SWITCH_DURATION);
  });

  // Down closes the player, sideways changes the track
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!shouldRender || !sheet) return undefined;
    let startX = 0;
    let startY = 0;
    let direction: 'x' | 'y' | 'none' | undefined;
    let x = 0;
    let y = 0;

    function handleStart(e: TouchEvent) {
      const target = e.target as HTMLElement;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      x = 0;
      y = 0;
      direction = e.touches.length > 1 || target.closest('[data-no-drag]') ? 'none' : undefined;
    }

    function handleMove(e: TouchEvent) {
      if (direction === 'none') return;
      x = e.touches[0].clientX - startX;
      y = e.touches[0].clientY - startY;
      if (!direction) {
        if (Math.max(Math.abs(x), Math.abs(y)) < DIRECTION_SLOP) {
          if (y > 0 && y > Math.abs(x) && sheet!.scrollTop <= 0 && e.cancelable) e.preventDefault();
          return;
        }
        const isOnReel = reelRef.current?.contains(e.target as Node);
        if (Math.abs(x) > Math.abs(y)) direction = isOnReel ? 'x' : 'none';
        else direction = y > 0 && sheet!.scrollTop <= 0 ? 'y' : 'none';
        if (direction === 'none') return;
      }
      if (e.cancelable) e.preventDefault();
      requestMutation(() => {
        if (direction === 'x' && reelRef.current && !isSwitchingRef.current) {
          reelRef.current.style.transition = 'none';
          reelRef.current.style.transform = `translateX(${x}px)`;
        } else if (direction === 'y') {
          sheet!.style.transition = 'none';
          sheet!.style.translate = `0 ${Math.max(0, y)}px`;
        }
      });
    }

    function handleEnd() {
      if (direction === 'x') {
        if (Math.abs(x) > SWIPE_DISTANCE) switchTrack(x < 0);
        else {
          requestMutation(() => {
            if (!reelRef.current) return;
            reelRef.current.style.transition = '';
            reelRef.current.style.transform = '';
          });
        }
      } else if (direction === 'y') {
        const shouldClose = y > CLOSE_DISTANCE;
        requestMutation(() => {
          sheet!.style.transition = '';
          sheet!.style.translate = '';
        });
        if (shouldClose) closeAudioPlaylistModal();
      }
      direction = undefined;
    }

    sheet.addEventListener('touchstart', handleStart, { passive: true });
    sheet.addEventListener('touchmove', handleMove, { passive: false });
    sheet.addEventListener('touchend', handleEnd);
    sheet.addEventListener('touchcancel', handleEnd);
    return () => {
      sheet.removeEventListener('touchstart', handleStart);
      sheet.removeEventListener('touchmove', handleMove);
      sheet.removeEventListener('touchend', handleEnd);
      sheet.removeEventListener('touchcancel', handleEnd);
    };
  }, [shouldRender, switchTrack, closeAudioPlaylistModal]);

  const handleToggleLyrics = useLastCallback(() => {
    setIsLyricsOpen((current) => !current);
    setIsLyricsExpanded(false);
    sheetRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const handleExpandLyrics = useLastCallback(() => setIsLyricsExpanded((current) => !current));

  const handleRepeat = useLastCallback(() => {
    setAudioPlayerRepeatMode({ repeatMode: repeatMode === 'none' ? 'all' : repeatMode === 'all' ? 'one' : 'none' });
  });

  const handleShuffle = useLastCallback(() => {
    setAudioPlayerOrderMode({ orderMode: orderMode === 'shuffle' ? 'default' : 'shuffle' });
  });

  const handleLike = useLastCallback(() => {
    if (!isExternal) {
      rememberTrack(audio!, canShare && message ? { chatId: message.chatId, messageId: message.id } : undefined);
    }
    void toggleLike(audio!, coverUrl);
  });

  const handleProfile = useLastCallback(() => toggleMusicInProfile({ audio: audio! }));

  const handlePlayQueued = useLastCallback((id: string) => {
    const track = following.find((current: PlaylistTrack) => current.audio.id === id);
    if (!track) return;
    playbackController.prepareTrackSwitch(makeTrackKeyFromItem(track.item));
    openAudioPlayer({ item: track.item });
    sheetRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const handleShowInChat = useLastCallback(() => {
    closeAudioPlaylistModal();
    focusMessage({
      chatId: message!.chatId,
      threadId: source?.type === 'chat' ? source.threadId : MAIN_THREAD_ID,
      messageId: message!.id,
    });
  });

  const handleForward = useLastCallback(() => {
    closeAudioPlaylistModal();
    openForwardMenu(message ? { fromChatId: message.chatId, messageIds: [message.id] }
      : { fromChatId: getGlobal().currentUserId!, audioItem: item });
  });

  const handleDownload = useLastCallback(() => downloadMedia({ media: audio!, originMessage: message }));

  if (!shouldRender || !audio) return undefined;

  const canShare = !isExternal && !message?.isProtected;
  const isLiked = getIsLiked(audio);
  const isInProfile = Boolean(savedMusicById?.[audio.id]);

  return (
    <Portal>
      <div className={buildClassName(styles.root, transitionClassNames)}>
        <div
          ref={sheetRef}
          className={buildClassName(styles.sheet, isLyricsExpanded && styles.expanded, 'no-scrollbar')}
          style={`--player-color: ${color}`}
          role="dialog"
          aria-label="Плеер"
        >
          <div className={styles.header}>
            <button
              type="button"
              className={styles.round}
              aria-label="Свернуть"
              onClick={() => closeAudioPlaylistModal()}
            >
              <Icon name="down" />
            </button>
            <span className={styles.source}>
              {isLyricsExpanded ? audio.title || audio.fileName : getSourceTitle(source, audio.id)}
            </span>
            <span className={styles.headerSpace} />
          </div>

          <div ref={reelRef} className={styles.reel}>
            <TrackCover key="prev" audio={prevTrack?.audio} className={buildClassName(styles.cover, styles.previous)} />
            {isLyricsOpen ? (
              <div key="lyrics" className={styles.lyrics} data-no-drag>
                <LyricsView audio={audio} isExpanded={isLyricsExpanded} />
                <button
                  type="button"
                  className={styles.expand}
                  aria-label={isLyricsExpanded ? 'Уменьшить текст' : 'Текст на весь экран'}
                  onClick={handleExpandLyrics}
                >
                  <Icon name={isLyricsExpanded ? 'collapse-modal' : 'expand-modal'} />
                </button>
              </div>
            ) : (
              <TrackCover
                key="now"
                audio={audio}
                className={buildClassName(styles.cover, !isPlaying && styles.paused)}
              />
            )}
            <TrackCover key="next" audio={nextTrack?.audio} className={buildClassName(styles.cover, styles.next)} />
          </div>

          <div className={styles.info}>
            <div className={styles.names}>
              <div className={styles.title}>{audio.title || audio.fileName}</div>
              <div className={styles.artist}>{audio.performer || 'Неизвестный исполнитель'}</div>
            </div>
            <button
              type="button"
              className={buildClassName(styles.round, isLiked && styles.liked)}
              aria-label="Нравится"
              aria-pressed={isLiked}
              onClick={handleLike}
            >
              <Icon name={isLiked ? 'heart' : 'heart-outline'} />
            </button>
          </div>

          {isLiveAudio(audio.id) ? <div className={styles.live}>Прямой эфир</div> : (
            <>
              <div className={styles.seek} data-no-drag>
                <PlayerSeekLine
                  duration={duration}
                  withThumb
                  isCentered
                  getProgress={playbackController.getProgressSignal()}
                  onSeek={playbackController.seek}
                />
              </div>
              <div className={styles.times}>
                <PlayerTime duration={duration} getProgress={playbackController.getProgressSignal()} />
                <span>{formatMediaDuration(duration)}</span>
              </div>
            </>
          )}

          <div className={styles.controls}>
            <button
              type="button"
              className={buildClassName(styles.side, orderMode === 'shuffle' && styles.on)}
              aria-label="Вперемешку"
              aria-pressed={orderMode === 'shuffle'}
              onClick={handleShuffle}
            >
              <Icon name="shuffle" />
            </button>
            <button
              type="button"
              className={styles.skip}
              aria-label="Предыдущий"
              onClick={() => switchTrack(false)}
            >
              <Icon name="skip-previous" />
            </button>
            <button
              type="button"
              className={styles.play}
              aria-label={isPlaying ? 'Пауза' : 'Играть'}
              onClick={playbackController.togglePlayPause}
            >
              <Icon name={isPlaying ? 'pause' : 'play'} />
            </button>
            <button
              type="button"
              className={styles.skip}
              aria-label="Следующий"
              disabled={!canGoNext}
              onClick={() => switchTrack(true)}
            >
              <Icon name="skip-next" />
            </button>
            <button
              type="button"
              className={buildClassName(styles.side, repeatMode !== 'none' && styles.on)}
              aria-label="Повтор"
              aria-pressed={repeatMode !== 'none'}
              onClick={handleRepeat}
            >
              <Icon name={repeatMode === 'one' ? 'repeat-one' : 'repeat'} />
            </button>
          </div>

          <div className={styles.actions}>
            {isWave && (
              <button type="button" className={styles.pill} onClick={handleDislike}>
                <Icon name="close" />
                Не нравится
              </button>
            )}
            <button
              type="button"
              className={buildClassName(styles.pill, isLyricsOpen && styles.pressed)}
              aria-pressed={isLyricsOpen}
              onClick={handleToggleLyrics}
            >
              <Icon name="text" />
              Текст
            </button>
            {canShare && (
              <>
                {message && (
                  <button type="button" className={styles.pill} onClick={handleShowInChat}>
                    <Icon name="eye-outline" />
                    В чат
                  </button>
                )}
                <button type="button" className={styles.pill} onClick={handleForward}>
                  <Icon name="forward" />
                  Переслать
                </button>
                <button type="button" className={styles.pill} onClick={handleDownload}>
                  <Icon name="download" />
                  Скачать
                </button>
                {savedMusicById && (
                  <button
                    type="button"
                    className={buildClassName(styles.pill, isInProfile && styles.pressed)}
                    aria-pressed={isInProfile}
                    onClick={handleProfile}
                  >
                    <Icon name="profile-music" />
                    {isInProfile ? 'В профиле' : 'В профиль'}
                  </button>
                )}
              </>
            )}
          </div>

          {!isLiveAudio(audio.id) && <PlayerMore audio={audio} isOpen={isOpen} />}

          {Boolean(following.length) && (
            <div className={styles.queue}>
              <h2 className={styles.queueTitle}>{orderMode === 'shuffle' ? 'Вперемешку из этого' : 'Дальше'}</h2>
              {following.map((track: PlaylistTrack) => (
                <TrackItem key={track.key} audio={track.audio} onPlay={handlePlayQueued} />
              ))}
            </div>
          )}
        </div>
      </div>
    </Portal>
  );
};

function getQueueTitle() {
  return getWaveState().isOn ? 'Моя волна' : 'Telegram';
}

function getSourceTitle(source: PlaybackSource | undefined, audioId: string) {
  if (isExternalAudio(audioId)) return getServiceTitle(audioId);
  if (source?.type === 'savedMusic') return source.peerId === QUEUE_PEER_ID ? getQueueTitle() : 'Музыка профиля';
  if (source?.type === 'chat') return 'Музыка из чата';
  return 'Telegram';
}

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => {
    const item = selectPlaybackItem(global);
    const media = selectPlaybackMedia(global, item);
    return {
      audio: media?.mediaType === 'audio' ? media : undefined,
      message: selectPlaybackMessage(global, item),
      source: selectPlaybackSource(global),
      item,
      prevKey: selectPrevTrackKey(global),
      nextKey: selectNextTrackKey(global),
      canGoNext: selectCanGoNext(global),
      canGoPrev: selectCanGoPrev(global),
      repeatMode: global.audioPlayer.repeatMode,
      orderMode: global.audioPlayer.orderMode,
      savedMusicById: global.users.savedMusicById,
    };
  },
)(MusicPlayer));
