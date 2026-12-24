import { memo, useEffect, useRef } from '../../lib/teact/teact';

import { getFeatureNumber, WALLPAPER_DIM_DEFAULT } from '../../plugins/features';
import { getLiveWallpaper, loadLiveWallpaper, subscribeToLiveWallpaper } from '../../plugins/liveWallpaper';
import { getIsPowerSaving } from '../../plugins/powerSaving';

import useForceUpdate from '../../hooks/useForceUpdate';

import styles from './LiveWallpaper.module.scss';

type OwnProps = {
  isActive?: boolean;
};

const REST_DELAY = 40000;
const REST_CHECK_INTERVAL = 5000;
const UNLOAD_DELAY = 10000;
const GESTURES = ['touchend', 'click', 'keydown'];
const TOUCHES = ['pointerdown', 'pointermove', 'touchstart', 'touchmove', 'wheel', 'keydown'];

const LiveWallpaper = ({ isActive }: OwnProps) => {
  const videoRef = useRef<HTMLVideoElement>();
  const forceUpdate = useForceUpdate();

  useEffect(loadLiveWallpaper, []);
  useEffect(() => subscribeToLiveWallpaper(forceUpdate), [forceUpdate]);

  const wallpaper = getLiveWallpaper();
  const url = wallpaper?.url;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url) return undefined;
    // An iPhone closes pages that hold much memory, and a loaded video holds a lot of it
    function unload() {
      if (!video!.hasAttribute('src')) return;
      video!.pause();
      video!.removeAttribute('src');
      video!.load();
    }

    if (!isActive) {
      video.pause();
      const timer = window.setTimeout(unload, UNLOAD_DELAY);
      return () => window.clearTimeout(timer);
    }

    let touchedAt = Date.now();

    function update() {
      const isResting = getIsPowerSaving() && Date.now() - touchedAt > REST_DELAY;
      if (document.hidden) {
        unload();
      } else if (isResting) {
        video!.pause();
      } else if (video!.paused) {
        if (!video!.hasAttribute('src')) video!.src = url!;
        // iOS refuses it without a gesture while it saves battery, so each gesture tries again
        void video!.play().catch(() => undefined);
      }
    }

    function handleTouch() {
      touchedAt = Date.now();
    }

    function handleGesture() {
      handleTouch();
      update();
    }

    update();
    const interval = window.setInterval(update, REST_CHECK_INTERVAL);
    document.addEventListener('visibilitychange', update);
    TOUCHES.forEach((name) => document.addEventListener(name, handleTouch, { passive: true, capture: true }));
    GESTURES.forEach((name) => document.addEventListener(name, handleGesture, { passive: true, capture: true }));
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
      TOUCHES.forEach((name) => document.removeEventListener(name, handleTouch, true));
      GESTURES.forEach((name) => document.removeEventListener(name, handleGesture, true));
    };
  }, [isActive, url]);

  if (!wallpaper) return undefined;

  return (
    <div className={styles.root} aria-hidden>
      {wallpaper.posterUrl && <img key="poster" src={wallpaper.posterUrl} className={styles.media} alt="" />}
      <video
        key={url}
        ref={videoRef}
        className={styles.media}
        poster={wallpaper.posterUrl}
        muted
        loop
        playsInline
        disablePictureInPicture
      />
      <div
        className={styles.dim}
        style={`opacity: ${getFeatureNumber('liveWallpaperDim', WALLPAPER_DIM_DEFAULT) / 100}`}
      />
    </div>
  );
};

export default memo(LiveWallpaper);
