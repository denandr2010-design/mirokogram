import { memo, useEffect, useRef, useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiMessage } from '../../../api/types';
import { ApiMediaFormat } from '../../../api/types';

import { ONE_TIME_MEDIA_TTL_SECONDS } from '../../../config';
import { getMediaHash } from '../../../global/helpers';
import { callApi } from '../../../api/gramjs';

import useInterval from '../../../hooks/schedulers/useInterval';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Spinner from '../../ui/Spinner';

import styles from './OneTimeMediaModal.module.scss';

type OwnProps = {
  message: ApiMessage;
  onClose: NoneToVoidFunction;
};

// The file is taken past the media cache and is gone from the device together with this view
const DisappearingView = ({ message, onClose }: OwnProps) => {
  const { markMessagesRead, showNotification } = getActions();
  const { disappearing, ttlSeconds = ONE_TIME_MEDIA_TTL_SECONDS } = message.content;
  const { photo, video } = disappearing!;
  const isOnce = ttlSeconds === ONE_TIME_MEDIA_TTL_SECONDS;

  const [url, setUrl] = useState<string>();
  const [secondsLeft, setSecondsLeft] = useState(Math.max(ttlSeconds, Math.ceil(video?.duration || 0)));
  const isShownRef = useRef(false);

  useEffect(() => {
    let blobUrl: string | undefined;
    let isClosed = false;
    const load = async () => {
      const hash = photo ? getMediaHash(photo, 'full') : getMediaHash(video!, 'download');
      const result = hash && await callApi('downloadMedia', { url: hash, mediaFormat: ApiMediaFormat.BlobUrl });
      const dataBlob = result && result.dataBlob;
      if (!dataBlob) throw new Error('No media');
      blobUrl = typeof dataBlob === 'string' ? dataBlob : URL.createObjectURL(dataBlob);
      if (isClosed) URL.revokeObjectURL(blobUrl);
      else setUrl(blobUrl);
    };
    load().catch(() => {
      if (isClosed) return;
      showNotification({ message: 'Не открылось. Попробуй ещё раз или посмотри в обычном Telegram.' });
      onClose();
    });
    return () => {
      isClosed = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [message, onClose, photo, video]);

  const handleError = useLastCallback(() => {
    showNotification({ message: 'Не открылось. Попробуй ещё раз или посмотри в обычном Telegram.' });
    onClose();
  });

  const handleShown = useLastCallback(() => {
    if (isShownRef.current) return;
    isShownRef.current = true;
    markMessagesRead({ chatId: message.chatId, messageIds: [message.id] });
  });

  useInterval(() => {
    if (!isShownRef.current) return;
    if (secondsLeft <= 1) onClose();
    else setSecondsLeft(secondsLeft - 1);
  }, url && !isOnce ? 1000 : undefined, true);

  return (
    <>
      <div className={styles.header}>
        <button type="button" className={styles.back} aria-label="Закрыть, фото исчезнет" onClick={onClose}>
          <Icon name="previous" />
        </button>
        <div className={styles.title}>{photo ? 'Исчезающее фото' : 'Исчезающее видео'}</div>
        <div className={styles.timer}>{isOnce ? <Icon name="view-once" /> : secondsLeft}</div>
      </div>
      {!url ? <Spinner color="white" /> : photo ? (
        <img
          className={styles.disappearing}
          src={url}
          alt=""
          draggable={false}
          onLoad={handleShown}
          onError={handleError}
        />
      ) : (
        <video
          className={styles.disappearing}
          src={url}
          autoPlay
          playsInline
          disablePictureInPicture
          onPlaying={handleShown}
          onError={handleError}
          onEnded={isOnce ? onClose : undefined}
        />
      )}
    </>
  );
};

export default memo(DisappearingView);
