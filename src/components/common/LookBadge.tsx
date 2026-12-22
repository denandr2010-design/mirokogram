import { memo, useEffect } from '../../lib/teact/teact';
import { getActions } from '../../global';

import buildClassName from '../../util/buildClassName';
import { subscribeToFeatures } from '../../plugins/features';
import { getBadge, subscribeToLooks } from '../../plugins/looks/sharedLooks';

import useForceUpdate from '../../hooks/useForceUpdate';
import useLastCallback from '../../hooks/useLastCallback';

import styles from './LookBadge.module.scss';

type OwnProps = {
  userId: string;
  name?: string;
  isInteractive?: boolean;
};

const ARROW = 'M5.6 11.3L18.2 6L12.8 18.6Q12.2 19.2 11.8 18.4L10.5 15.3Q10.1 14.1 8.9 13.6L6 12.4Q5.2 11.9 5.6 11.3Z';

const LookBadge = ({ userId, name, isInteractive }: OwnProps) => {
  const { showNotification } = getActions();

  const forceUpdate = useForceUpdate();
  useEffect(() => subscribeToLooks(forceUpdate), [forceUpdate]);
  useEffect(() => subscribeToFeatures(forceUpdate), [forceUpdate]);

  const badge = getBadge(userId);

  const handleClick = useLastCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    showNotification({
      message: badge === 'owner' ? `${name} — создатель Mirokogram` : `${name} пользуется Mirokogram`,
    });
  });

  if (!badge) return undefined;

  const isOwner = badge === 'owner';
  return (
    <span
      className={buildClassName(styles.root, isOwner && styles.owner)}
      role={isInteractive ? 'button' : 'img'}
      aria-label={isOwner ? 'Создатель Mirokogram' : 'Пользователь Mirokogram'}
      onClick={isInteractive ? handleClick : undefined}
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        {isOwner && (
          <path
            className={styles.seal}
            d="M12 1L14.8 3.2L18.4 2.9L19.4 6.3L22.4 8.3L21.2 11.7L22.4 15L19.5 17.1L18.5 20.6L14.9 20.4L12 22.6L9.1
              20.4L5.5 20.6L4.5 17.1L1.6 15L2.8 11.7L1.6 8.3L4.6 6.3L5.6 2.9L9.2 3.2Z"
          />
        )}
        <path
          className={styles.arrow}
          d={ARROW}
          transform={isOwner ? 'translate(3 2.7) scale(0.75)' : 'translate(-0.6 -0.9) scale(1.05)'}
        />
      </svg>
    </span>
  );
};

export default memo(LookBadge);
