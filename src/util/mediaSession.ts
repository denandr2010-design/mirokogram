export type MediaSessionHandlers = {
  play?: () => void;
  pause?: () => void;
  stop?: () => void;

  previoustrack?: () => void;
  nexttrack?: () => void;

  togglemicrophone?: () => void;
  togglecamera?: () => void;
  hangup?: () => void;

  seekbackward?: (details: MediaSessionActionDetails) => void;
  seekforward?: (details: MediaSessionActionDetails) => void;
  seekto?: ((details: MediaSessionActionDetails) => void);
};

interface MediaMetadataParameters {
  title?: string;
  artist?: string;
  album?: string;
  artwork?: MediaImage[];
}

// Long enough for iOS to take the page out of its player
const AUDIO_SESSION_RELEASE_MS = 300;

let audioSessionTimeout: number | undefined;
let isMicrophoneWatched = false;

const DEFAULT_HANDLERS = {
  play: undefined,
  pause: undefined,
  seekbackward: undefined,
  seekforward: undefined,
  previoustrack: undefined,
  nexttrack: undefined,
  stop: undefined,
  seekto: undefined,
};

export function registerMediaSession(metadata?: MediaMetadata, handlers?: MediaSessionHandlers) {
  const { mediaSession } = window.navigator;
  if (mediaSession) {
    if (metadata) updateMetadata(metadata);
    if (handlers) setMediaSessionHandlers(handlers);
  } else {
    // eslint-disable-next-line no-console
    console.warn('MediaSession API not supported in this browser');
  }
}

export function updateMetadata(metadata?: MediaMetadata) {
  const { mediaSession } = window.navigator;
  if (mediaSession) {
    // eslint-disable-next-line no-null/no-null
    mediaSession.metadata = metadata ?? null;
  }
}

export function setMediaSessionHandlers(handlers: MediaSessionHandlers) {
  const { mediaSession } = window.navigator;
  if (mediaSession) {
    Object.entries({ ...DEFAULT_HANDLERS, ...handlers }).forEach(([key, handler]) => {
      try {
        // @ts-ignore API not standardized yet
        mediaSession.setActionHandler(key, handler);
      } catch (err) {
        // Handler not supported, ignoring
      }
    });
  }
}

export function clearMediaSession() {
  const { mediaSession } = window.navigator;
  if (mediaSession) {
    // eslint-disable-next-line no-null/no-null
    mediaSession.metadata = null;
    setMediaSessionHandlers(DEFAULT_HANDLERS);
    if (mediaSession.playbackState) mediaSession.playbackState = 'none';
    mediaSession.setPositionState?.();
  }
}

/**
 * iOS keeps a silent page in its player while any media element is left on it, unless the page is of a kind that has
 * no player. The microphone works only with `auto`, so this is not for the time of a call.
 */
export function releaseAudioSession() {
  const { audioSession } = window.navigator;
  if (!audioSession) return;

  window.clearTimeout(audioSessionTimeout);
  audioSession.type = 'ambient';
  audioSessionTimeout = window.setTimeout(restoreAudioSession, AUDIO_SESSION_RELEASE_MS);
}

/** Sounds as a part of the page, so iOS shows no player. The price is that the silent mode mutes it */
export function hideFromSystemPlayer() {
  const { audioSession } = window.navigator;
  if (!audioSession) return;

  watchMicrophone();
  window.clearTimeout(audioSessionTimeout);
  audioSessionTimeout = undefined;
  audioSession.type = 'ambient';
}

// Calls and recordings ask for the microphone in many places, and with `ambient` they would get silence
function watchMicrophone() {
  const { mediaDevices } = window.navigator;
  if (isMicrophoneWatched || !mediaDevices?.getUserMedia) return;
  isMicrophoneWatched = true;

  const getUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
  mediaDevices.getUserMedia = (constraints) => {
    restoreAudioSession();
    return getUserMedia(constraints);
  };
}

export function restoreAudioSession() {
  const { audioSession } = window.navigator;
  if (audioSession?.type !== 'ambient') return;

  window.clearTimeout(audioSessionTimeout);
  audioSessionTimeout = undefined;
  audioSession.type = 'auto';
}

export function setPlaybackState(state: 'none' | 'paused' | 'playing' = 'none') {
  const { mediaSession } = window.navigator;
  if (mediaSession && mediaSession.playbackState) {
    mediaSession.playbackState = state;
  }
}

export function setPositionState(state?: MediaPositionState) {
  if (!state || state.position === undefined || !state.duration) return;
  state.position = Math.min(state.position, state.duration);

  const { mediaSession } = window.navigator;
  mediaSession?.setPositionState?.(state);
}

export function buildMediaMetadata({
  title, artist, album, artwork,
}: MediaMetadataParameters) {
  if ('MediaMetadata' in window) {
    return new window.MediaMetadata({
      title,
      artist,
      album,
      artwork,
    });
  }
  return undefined;
}
