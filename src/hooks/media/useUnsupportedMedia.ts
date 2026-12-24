import type { ElementRef } from '../../lib/teact/teact';
import { useEffect, useRef, useState } from '../../lib/teact/teact';
import { getActions } from '../../global';

import { IS_MOBILE } from '../../util/browser/windowEnvironment';
import { describeVideo, loadWholeVideo } from '../../util/media/wholeVideo';
import useLastCallback from '../useLastCallback';

const NOTIFICATION_DURATION = 8000;
// Safari may start with a video whose size it doesn't know yet
const SIZE_CHECK_DELAY = 3000;

export default function useUnsupportedMedia(
  ref: ElementRef<HTMLVideoElement>, shouldDisableNotification?: boolean, isDisabled?: boolean,
) {
  const { showNotification } = getActions();
  const [isUnsupported, setIsUnsupported] = useState(false);
  const spareUrlRef = useRef<string>();
  const sizeTimerRef = useRef<number>();

  const handleUnsupported = useLastCallback(async (url: string) => {
    setIsUnsupported(true);
    if (shouldDisableNotification) return;

    const format = await describeVideo(url).catch(() => undefined);
    if (format) {
      showNotification({
        message: `Этот браузер не умеет показывать такое видео (${format}). В обычном Telegram оно откроется`,
        duration: NOTIFICATION_DURATION,
      });
      return;
    }

    showNotification({
      message: {
        key: IS_MOBILE ? 'VideoUnsupportedMobile' : 'VideoUnsupportedDesktop',
        options: { withNodes: true, withMarkdown: true, renderTextFilters: ['br', 'links'] },
      },
      duration: NOTIFICATION_DURATION,
    });
  });

  const onError = useLastCallback(async (event: Event | { currentTarget: HTMLVideoElement }) => {
    const target = event.currentTarget as HTMLVideoElement;
    const { error, src } = target;
    if (!error || !src) return;

    // https://developer.mozilla.org/en-US/docs/Web/API/MediaError/code
    if (error.code !== 3 && error.code !== 4) return;

    const spareUrl = src !== spareUrlRef.current && await loadWholeVideo(src).catch(() => undefined);
    // Unmounted or got another video while this one was being loaded
    if (ref.current !== target || target.src !== src) return;
    if (!spareUrl) {
      void handleUnsupported(src);
      return;
    }

    spareUrlRef.current = spareUrl;
    target.src = spareUrl;
  });

  const onCanPlay = useLastCallback((event: Event) => {
    const target = event.currentTarget as HTMLVideoElement;

    if (target.videoHeight && target.videoWidth) return;

    clearTimeout(sizeTimerRef.current);
    sizeTimerRef.current = window.setTimeout(() => {
      if (ref.current === target && target.readyState && (!target.videoHeight || !target.videoWidth)) {
        void handleUnsupported(target.src);
      }
    }, SIZE_CHECK_DELAY);
  });

  useEffect(() => {
    if (isDisabled) return undefined;

    const { current } = ref;
    if (!current) {
      return undefined;
    }

    current.addEventListener('error', onError);
    current.addEventListener('canplay', onCanPlay);
    // It may have failed before this effect
    if (current.error) void onError({ currentTarget: current });

    return () => {
      clearTimeout(sizeTimerRef.current);
      current.removeEventListener('error', onError);
      current.removeEventListener('canplay', onCanPlay);
    };
  }, [isDisabled, ref]);

  return isUnsupported;
}
