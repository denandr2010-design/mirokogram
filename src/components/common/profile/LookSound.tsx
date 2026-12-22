import type { ElementRef } from '../../../lib/teact/teact';
import { memo, useEffect } from '../../../lib/teact/teact';

import { isCurrentElementPlaying } from '../../../util/audioPlayback/playbackController';
import buildClassName from '../../../util/buildClassName';
import { getSharedPage, getSharedVideoUrl, subscribeToLooks } from '../../../plugins/looks/sharedLooks';
import { getOwnPage, getOwnVideoUrl, subscribeToOwnMedia } from '../../../plugins/profileLook';

import useFlag from '../../../hooks/useFlag';
import useForceUpdate from '../../../hooks/useForceUpdate';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../icons/Icon';

type OwnProps = {
  // Without it the banner is the user's own
  userId?: string;
  videoRef: ElementRef<HTMLVideoElement>;
  className?: string;
};

// The sound of the own banner starts by itself, and that of others waits for the button
const LookSound = ({ userId, videoRef, className }: OwnProps) => {
  const forceUpdate = useForceUpdate();
  const [isLoud, markLoud, unmarkLoud] = useFlag();

  const url = userId ? getSharedVideoUrl(userId, 'banner') : getOwnVideoUrl('banner');
  const isShown = Boolean(url && (userId ? getSharedPage(userId) : getOwnPage())?.look.hasSound);

  useEffect(() => (
    userId ? subscribeToLooks(forceUpdate) : subscribeToOwnMedia(forceUpdate)
  ), [userId, forceUpdate]);

  const setSound = useLastCallback(async (isOn: boolean) => {
    const video = videoRef.current;
    if (!video) return false;
    video.muted = !isOn;
    try {
      await video.play();
    } catch {
      video.muted = true;
      void video.play().catch(() => undefined);
    }
    if (video.muted) unmarkLoud();
    else markLoud();
    return !video.muted;
  });

  useEffect(() => {
    if (!isShown) return undefined;
    const video = videoRef.current;
    let isWaiting = false;

    // Safari lets a sound start only from a touch
    function handleTouch(e: Event) {
      stopWaiting();
      if (!(e.target as HTMLElement).closest?.('.mg-sound')) void setSound(true);
    }

    function stopWaiting() {
      if (isWaiting) document.removeEventListener('click', handleTouch, true);
      isWaiting = false;
    }

    if (!userId && !isCurrentElementPlaying()) {
      void setSound(true).then((isStarted) => {
        if (isStarted || videoRef.current !== video) return;
        isWaiting = true;
        document.addEventListener('click', handleTouch, true);
      });
    }
    return () => {
      stopWaiting();
      if (video) video.muted = true;
      unmarkLoud();
    };
  }, [isShown, url, userId, videoRef, setSound, unmarkLoud]);

  if (!isShown) return undefined;

  return (
    <button
      type="button"
      className={buildClassName('mg-sound', className)}
      aria-label={isLoud ? 'Выключить звук баннера' : 'Включить звук баннера'}
      onClick={() => setSound(!isLoud)}
    >
      <Icon name={isLoud ? 'speaker-story' : 'speaker-muted-story'} />
    </button>
  );
};

export default memo(LookSound);
