import { createCallbackManager } from '../../util/callbacks';

// The page of the music that its bar has opened

export type MusicSection = 'wave' | 'liked';

const listeners = createCallbackManager();

let section: MusicSection = 'wave';

export function getMusicSection() {
  return section;
}

/** Also called for the page that is open already, to come back to it from its lists */
export function openMusicSection(next: MusicSection) {
  section = next;
  listeners.runCallbacks();
}

export function subscribeToMusicSection(callback: NoneToVoidFunction) {
  return listeners.addCallback(callback);
}
