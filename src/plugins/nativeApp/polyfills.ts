import { askNative, callNative, IS_NATIVE_APP, subscribeToNative } from './bridge';
import { shareFiles } from './files';

// A view inside an application lacks a part of what browsers have, although the phone itself can do it all

const PICTURE_SIZE = 512;

type Handlers = Record<string, ((details: MediaSessionActionDetails) => void) | null | undefined>;

if (IS_NATIVE_APP) {
  addNotifications();
  define(navigator, 'mediaSession', buildMediaSession());
  define(navigator, 'canShare', () => true);
  define(navigator, 'share', async ({ files, text, title, url }: ShareData) => {
    const fullText = [title, text, url].filter(Boolean).join('\n');
    if (files?.length) await shareFiles(files, fullText);
    else callNative('shareText', { text: fullText });
  });
  define(navigator, 'wakeLock', {
    request: () => {
      callNative('keepScreenOn', { isOn: true });
      return Promise.resolve({
        release: () => {
          callNative('keepScreenOn', { isOn: false });
          return Promise.resolve();
        },
      });
    },
  });
  if (navigator.clipboard) define(navigator.clipboard, 'readText', () => askNative<string>('clipboard'));
}

function define(target: object, key: string, value: unknown) {
  Object.defineProperty(target, key, { configurable: true, value });
}

// Messages go to the system through `showNativeMessage`. This is only for the settings that ask about the permission
function addNotifications() {
  let permission: NotificationPermission = 'default';
  void askNative<{ hasNotifications: boolean }>('status').then(({ hasNotifications }) => {
    if (hasNotifications) permission = 'granted';
  });
  const shim = {
    get permission() {
      return permission;
    },
    requestPermission: async () => {
      permission = await askNative<boolean>('askNotifications') ? 'granted' : 'denied';
      return permission;
    },
  };
  define(window, 'Notification', shim);
}

function buildMediaSession() {
  const handlers: Handlers = {};
  let metadata: MediaMetadataInit | null | undefined;
  let playbackState: MediaSessionPlaybackState = 'none';
  let position: MediaPositionState = {};
  let artwork = '';
  let artworkUrl: string | undefined;
  let timer: number | undefined;

  if (!('MediaMetadata' in window)) {
    define(window, 'MediaMetadata', class {
      constructor(init: MediaMetadataInit) {
        Object.assign(this, init);
      }
    });
  }

  subscribeToNative('media', ({ action, time }) => {
    handlers[action]?.({ action, seekTime: time });
  });

  // Several properties change at once
  function schedule() {
    window.clearTimeout(timer);
    timer = window.setTimeout(send);
  }

  function send() {
    if (!metadata || playbackState === 'none') {
      callNative('mediaEnd');
      return;
    }
    callNative('media', {
      title: metadata.title || '',
      artist: metadata.artist || '',
      artwork,
      isPlaying: playbackState === 'playing',
      duration: Number.isFinite(position.duration) ? position.duration : 0,
      position: position.position || 0,
      rate: position.playbackRate || 1,
      hasNext: Boolean(handlers.nexttrack),
      hasPrevious: Boolean(handlers.previoustrack),
      canSeek: Boolean(handlers.seekto),
    });
  }

  async function loadArtwork(url?: string) {
    if (url === artworkUrl) return;
    artworkUrl = url;
    const picture = url ? await readPicture(url).catch(() => '') : '';
    if (artworkUrl !== url) return;
    artwork = picture;
    schedule();
  }

  return {
    get metadata() {
      return metadata;
    },
    set metadata(value) {
      metadata = value;
      void loadArtwork(value?.artwork?.[0]?.src);
      schedule();
    },
    get playbackState() {
      return playbackState;
    },
    set playbackState(value) {
      playbackState = value;
      schedule();
    },
    setActionHandler(action: string, handler?: Handlers[string]) {
      if (Boolean(handlers[action]) !== Boolean(handler)) schedule();
      handlers[action] = handler;
    },
    setPositionState(value?: MediaPositionState) {
      position = value || {};
      schedule();
    },
  };
}

/** The picture as text, small enough to be sent with every change */
export async function readPicture(url: string, size = PICTURE_SIZE) {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob());
  const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}
