import { memo } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiMessage } from '../../../api/types';

import { ONE_TIME_MEDIA_TTL_SECONDS } from '../../../config';
import { isMessageLocal } from '../../../global/helpers';
import buildClassName from '../../../util/buildClassName';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import MediaSpoiler from '../../common/MediaSpoiler';

import styles from './DisappearingMedia.module.scss';

type OwnProps = {
  message: ApiMessage;
};

const WIDTH = 200;
const HEIGHT = 120;
const FLAME_PATH = 'M12.7 1.7c-.6-.4-1.3 0-1.3.7.1 3-.9 4.9-2.2 6.5-.3-1-.7-1.7-1.2-2.3-.4-.5-1.1-.4-1.4.1'
  + 'C4.7 9.3 3.5 11.5 3.5 14c0 4.7 3.8 8.3 8.5 8.3s8.5-3.6 8.5-8.3c0-5.2-3.4-9.4-7.8-12.3z';

const DisappearingMedia = ({ message }: OwnProps) => {
  const { openOneTimeMediaModal } = getActions();
  const { disappearing, ttlSeconds } = message.content;
  const { photo, video } = disappearing!;
  const isOnce = ttlSeconds === ONE_TIME_MEDIA_TTL_SECONDS;
  const canOpen = !message.isOutgoing && !isMessageLocal(message);
  const title = photo ? 'Исчезающее фото' : 'Исчезающее видео';

  const handleClick = useLastCallback(() => {
    if (canOpen) openOneTimeMediaModal({ message });
  });

  return (
    <button
      type="button"
      className={buildClassName('media-inner no-selection', styles.root)}
      style={`width: ${WIDTH}px; height: ${HEIGHT}px`}
      aria-label={isOnce ? `${title}, можно посмотреть один раз` : `${title} на ${ttlSeconds} с`}
      disabled={!canOpen}
      onClick={handleClick}
    >
      <MediaSpoiler
        isVisible
        thumbDataUri={(photo || video)?.thumbnail?.dataUri}
        width={WIDTH}
        height={HEIGHT}
        className={styles.dust}
      />
      <span className={styles.flame}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d={FLAME_PATH}
          />
        </svg>
      </span>
      <span className={styles.badge}>
        <Icon name="reload" />
        {isOnce ? '1' : `${ttlSeconds} с`}
      </span>
    </button>
  );
};

export default memo(DisappearingMedia);
