/*
 * Thanks to Ace Monkey for this mind-blowing patch.
 */

// Without its end the patch would hide the progress and the end of a track for good
const MAX_DANCE_DURATION = 4000;
const END_TOLERANCE = 1.5;

export function patchSafariProgressiveAudio(audioEl: HTMLAudioElement) {
  if (audioEl.dataset.patchedForSafari) {
    return;
  }
  audioEl.dataset.patchedForSafari = 'true';

  let danceAbortController: AbortController | undefined;

  function abortDance() {
    danceAbortController?.abort();
    danceAbortController = undefined;
    delete audioEl.dataset.patchForSafariInProgress;
  }

  audioEl.addEventListener('emptied', () => {
    abortDance();
    delete audioEl.dataset.patchAppliedForSafari;
  });

  audioEl.addEventListener('play', () => {
    if (audioEl.dataset.patchAppliedForSafari) {
      return;
    }
    audioEl.dataset.patchAppliedForSafari = 'true';

    danceAbortController = new AbortController();
    const { signal } = danceAbortController;

    // No `progress` comes for a track that is already loaded, and it needs no patch either
    function onProgress() {
      if (!audioEl.buffered.length) {
        return;
      }
      if (audioEl.paused) {
        abortDance();
        delete audioEl.dataset.patchAppliedForSafari;
        return;
      }
      audioEl.removeEventListener('progress', onProgress);
      // The length of a live stream is not known, so there is no end to go to
      if (!Number.isFinite(audioEl.duration) || getIsLoaded(audioEl)) return;

      const t = audioEl.currentTime;
      audioEl.dataset.patchForSafariInProgress = 'true';
      audioEl.currentTime = Math.max(0, audioEl.duration - 1);
      const timeout = window.setTimeout(finish, MAX_DANCE_DURATION);

      function finish() {
        window.clearTimeout(timeout);
        if (signal.aborted) return;
        abortDance();
        audioEl.currentTime = t;
        if (audioEl.paused && !audioEl.dataset.preventPlayAfterPatch) {
          audioEl.play().catch(() => undefined);
        }
      }

      audioEl.addEventListener('progress', finish, { once: true, signal });
      audioEl.addEventListener('ended', finish, { once: true, signal });
    }

    audioEl.addEventListener('progress', onProgress, { signal });
  });
}

export function isSafariPatchInProgress(audioEl: HTMLAudioElement) {
  return Boolean(audioEl.dataset.patchForSafariInProgress);
}

function getIsLoaded({ buffered, duration }: HTMLAudioElement) {
  return buffered.length > 0 && buffered.start(0) === 0
    && buffered.end(buffered.length - 1) >= duration - END_TOLERANCE;
}
