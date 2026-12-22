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
    />
  );
};

export default memo(LookBadge);
