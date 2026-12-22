import { memo } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiMessage } from '../../../api/types';

import { ONE_TIME_MEDIA_TTL_SECONDS } from '../../../config';
import { isMessageLocal } from '../../../global/helpers';
import buildClassName from '../../../util/buildClassName';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';

import styles from './DisappearingMedia.module.scss';

type OwnProps = {
  message: ApiMessage;
};

const DisappearingMedia = ({ message }: OwnProps) => {
  const { openOneTimeMediaModal } = getActions();
  const { disappearing, ttlSeconds } = message.content;
  const { photo, video } = disappearing!;
  const thumbUri = (photo || video)?.thumbnail?.dataUri;
  const isOnce = ttlSeconds === ONE_TIME_MEDIA_TTL_SECONDS;
  const canOpen = !message.isOutgoing && !isMessageLocal(message);

  const handleClick = useLastCallback(() => {
    if (canOpen) openOneTimeMediaModal({ message });
  });

  return (
    <button
      type="button"
      className={buildClassName('media-inner no-selection', styles.root)}
      disabled={!canOpen}
      onClick={handleClick}
    >
      {thumbUri && <img className={styles.thumb} src={thumbUri} alt="" draggable={false} />}
      <span className={styles.badge}><Icon name={isOnce ? 'view-once' : 'timer'} /></span>
      <span className={styles.title}>{photo ? 'Фото' : 'Видео'}</span>
      <span className={styles.subtitle}>
        {isOnce ? 'Можно посмотреть один раз' : `Исчезнет через ${ttlSeconds} с после открытия`}
      </span>
    </button>
  );
};

export default memo(DisappearingMedia);
