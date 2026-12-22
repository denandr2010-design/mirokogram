import { memo, useEffect } from '../../../lib/teact/teact';

import type { AvatarPlace } from '../../../plugins/looks/look';

import buildClassName from '../../../util/buildClassName';
import buildStyle from '../../../util/buildStyle';
import { getColor, getIsOwnDecor } from '../../../plugins/looks/look';
import { getSharedDecors, subscribeToLooks } from '../../../plugins/looks/sharedLooks';
import { getShownOwnDecors, subscribeToOwnMedia } from '../../../plugins/profileLook';

import useForceUpdate from '../../../hooks/useForceUpdate';

type OwnProps = {
  // Without it the decorations are the user's own
  userId?: string;
  place: AvatarPlace;
};

const LookDecor = ({ userId, place }: OwnProps) => {
  const forceUpdate = useForceUpdate();
  const decors = userId ? getSharedDecors(userId, place) : getShownOwnDecors(place);

  useEffect(() => (
    userId ? subscribeToLooks(forceUpdate) : subscribeToOwnMedia(forceUpdate)
  ), [userId, forceUpdate]);

  if (!decors?.length) return undefined;

  return decors.map(({
    key, image, size, x, y, angle, isBehind, isFlipped, motion, glow, hue, opacity,
  }, index) => {
    const color = getColor(glow);
    const filters = [
      hue && `hue-rotate(${hue}deg)`,
      color && `drop-shadow(0 0 0.125rem ${color}) drop-shadow(0 0 0.375rem ${color})`,
    ].filter(Boolean);
    return (
      <span
        key={index}
        className={buildClassName('mg-decor', isBehind && 'mg-decor-behind')}
        style={buildStyle(
          `--decor-size: ${size / 100}`,
          `--decor-x: ${x}`,
          `--decor-y: ${y}`,
          `rotate: ${angle}deg`,
          opacity !== 100 && `opacity: ${opacity / 100}`,
        )}
        aria-hidden
      >
        <span
          className={buildClassName('mg-decor-image', motion && `mg-decor-${motion}`)}
          style={buildStyle(
            `background-image: ${image}`,
            getIsOwnDecor(key) && 'inset: 11.5%',
            isFlipped && 'scale: -1 1',
            Boolean(filters.length) && `filter: ${filters.join(' ')}`,
          )}
        />
      </span>
    );
  });
};

export default memo(LookDecor);
