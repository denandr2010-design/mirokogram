import type { ApiAudio } from '../../api/types';
import type { GlobalState } from '../../global/types';
import type { PlaybackItemRef, PlaylistKey } from '../../types';
import { MAIN_THREAD_ID } from '../../api/types';

import {
  selectChatPlaylistTrack, selectCurrentPlaylistKey, selectPlaybackMedia, selectPlaybackSource, selectPlaylistKeys,
  selectPlaylistNextDelta,
} from '../../global/selectors/audioPlayer';
import { isSearchResultKey, parseSearchResultKey } from '../../util/keys/searchResultKey';

export type PlaylistTrack = { key: PlaylistKey; audio: ApiAudio; item: PlaybackItemRef };

export function selectPlaylistTrack(global: GlobalState, key?: PlaylistKey): PlaylistTrack | undefined {
  const source = selectPlaybackSource(global);
  if (key === undefined || !source) return undefined;

  let item: PlaybackItemRef | undefined;
  if (source.type === 'chat') {
    item = {
      type: 'message',
      chatId: source.chatId,
      threadId: source.threadId,
      ...selectChatPlaylistTrack(global, source.chatId, key),
    };
  } else if (source.type === 'globalSearch' && isSearchResultKey(key)) {
    const [chatId, messageId] = parseSearchResultKey(key);
    item = {
      type: 'message', chatId, threadId: MAIN_THREAD_ID, messageId,
    };
  } else if (source.type === 'savedMusic' && typeof key === 'string') {
    item = { type: 'savedMusic', peerId: source.peerId, audioId: key };
  }

  const media = item && selectPlaybackMedia(global, item);
  return item && media?.mediaType === 'audio' ? { key, audio: media, item } : undefined;
}

// Tracks in the order they will play, up to the limit
export function selectFollowingTracks(global: GlobalState, limit: number) {
  const keys = selectPlaylistKeys(global);
  const currentKey = selectCurrentPlaylistKey(global);
  const step = selectPlaylistNextDelta(global);
  if (!keys || currentKey === undefined || !step) return [];

  const tracks: PlaylistTrack[] = [];
  const start = keys.indexOf(currentKey);
  if (start === -1) return [];
  for (let index = start + step; keys[index] !== undefined && tracks.length < limit; index += step) {
    const track = selectPlaylistTrack(global, keys[index]);
    if (track) tracks.push(track);
  }
  return tracks;
}
