import { memo, useEffect } from '../../../lib/teact/teact';

import buildStyle from '../../../util/buildStyle';
import { getSharedDecors, subscribeToLooks } from '../../../plugins/looks/sharedLooks';
import { getShownOwnDecors, subscribeToOwnMedia } from '../../../plugins/profileLook';

import useForceUpdate from '../../../hooks/useForceUpdate';

type OwnProps = {
  // Without it the decorations are the user's own
  userId?: string;
};

const LookDecor = ({ userId }: OwnProps) => {
  const forceUpdate = useForceUpdate();
  const decors = userId ? getSharedDecors(userId) : getShownOwnDecors();

  useEffect(() => (
    userId ? subscribeToLooks(forceUpdate) : subscribeToOwnMedia(forceUpdate)
  ), [userId, forceUpdate]);

  if (!decors?.length) return undefined;

  return decors.map(({ image, size, x, y, angle, isBehind }, index) => (
    <span
      key={index}
      className="mg-decor"
      style={buildStyle(
        `background-image: ${image}`,
        `--decor-size: ${size / 100}`,
        `--decor-x: ${x}`,
        `--decor-y: ${y}`,
        `rotate: ${angle}deg`,
        isBehind && 'z-index: -1',
      )}
      aria-hidden
    />
  ));
};

export default memo(LookDecor);
