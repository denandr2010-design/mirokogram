import { memo, useEffect, useRef, useState } from '../../../lib/teact/teact';

import buildClassName from '../../../util/buildClassName';
import { getIsFeatureOn } from '../../../plugins/features';

import Icon from '../../common/icons/Icon';

import styles from './GallerySheet.module.scss';

type OwnProps = {
  isActive: boolean;
  onClick: NoneToVoidFunction;
};

// The sheet slides in first, so that the question of iOS doesn't cut its animation
const START_DELAY = 450;
const REFUSED_KEY = 'mirokogram-camera-refused';

const GalleryCamera = ({ isActive, onClick }: OwnProps) => {
  const videoRef = useRef<HTMLVideoElement>();
  const [isLive, setIsLive] = useState(false);

  useEffect(() => {
    if (!isActive || !getIsFeatureOn('liveCamera') || !navigator.mediaDevices || getWasRefused()) return undefined;
    let stream: MediaStream | undefined;
    let isGone = false;
    const timer = window.setTimeout(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 640 } },
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'NotAllowedError') rememberRefusal();
        return;
      }
      const video = videoRef.current;
      if (isGone || !video) {
        stopStream(stream);
        return;
      }
      video.srcObject = stream;
      await video.play().then(() => setIsLive(true)).catch(() => undefined);
    }, START_DELAY);

    return () => {
      isGone = true;
      window.clearTimeout(timer);
      setIsLive(false);
      if (stream) stopStream(stream);
    };
  }, [isActive]);

  return (
    <button type="button" className={styles.camera} aria-label="Камера" onClick={onClick}>
      <video ref={videoRef} className={buildClassName(styles.live, isLive && styles.shown)} muted playsInline />
      <Icon name="camera" />
    </button>
  );
};

function stopStream(stream: MediaStream) {
  stream.getTracks().forEach((track) => track.stop());
}

function getWasRefused() {
  try {
    return Boolean(localStorage.getItem(REFUSED_KEY));
  } catch {
    return false;
  }
}

function rememberRefusal() {
  try {
    localStorage.setItem(REFUSED_KEY, '1');
  } catch {
    // Asked again next time then
  }
}

export default memo(GalleryCamera);
