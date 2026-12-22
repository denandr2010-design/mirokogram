import { memo, useEffect } from '../../../lib/teact/teact';

import buildClassName from '../../../util/buildClassName';
import buildStyle from '../../../util/buildStyle';
import { getIsFeatureOn } from '../../../plugins/features';
import {
  getGradientColors, getHasPage, getMediaImage, OWN_PICTURE,
} from '../../../plugins/looks/look';
import { getEffectImage } from '../../../plugins/looks/pageEffects';
import { getSharedPage, noteOpenedProfile, subscribeToLooks } from '../../../plugins/looks/sharedLooks';
import { getOwnPage, subscribeToOwnMedia } from '../../../plugins/profileLook';

import useForceUpdate from '../../../hooks/useForceUpdate';

type OwnProps = {
  // Without it the page is the user's own
  userId?: string;
};

// The blurred edges are moved out of sight
const BLUR_REACH = 2;

const LookPage = ({ userId }: OwnProps) => {
  const forceUpdate = useForceUpdate();

  useEffect(() => {
    if (userId) noteOpenedProfile(userId);
  }, [userId]);

  useEffect(() => (
    userId ? subscribeToLooks(forceUpdate) : subscribeToOwnMedia(forceUpdate)
  ), [userId, forceUpdate]);

  const shown = userId ? getSharedPage(userId) : getOwnPage();
  if (!shown) return undefined;

  const { look, media } = shown;
  const {
    back, dim, blur, x, zoom, isScrolling, effect,
  } = look.page;
  const isStill = getIsFeatureOn('profileStill');
  const picture = back === OWN_PICTURE ? media.page : undefined;
  const colors = getGradientColors(back);
  const hasBack = getHasPage(look, Boolean(picture));
  if (!hasBack && !effect) return undefined;

  const image = picture ? getMediaImage(picture) : `linear-gradient(160deg, ${colors})`;
  const effectImage = effect && getEffectImage(effect);

  return (
    <div className={buildClassName('mg-page', isScrolling && Boolean(picture) && 'mg-page-scrolling')} aria-hidden>
      {hasBack && (
        <div className="mg-page-box">
          <div
            className={buildClassName('mg-page-back', colors && !isStill && 'mg-page-flowing')}
            style={buildStyle(
              `background-image: ${image}`,
              Boolean(blur) && `filter: blur(${blur}px); inset: -${blur * BLUR_REACH}px`,
              Boolean(picture) && `background-position: ${x}% 50%`,
              Boolean(picture) && zoom !== 100 && `scale: ${zoom / 100}; transform-origin: ${x}% 0`,
            )}
          >
            {picture?.isVideo && !isStill && (
              <video
                key={picture.url}
                className="mg-page-video"
                style={`object-position: ${x}% 50%`}
                src={picture.url}
                muted
                autoPlay
                loop
                playsInline
                disablePictureInPicture
              />
            )}
          </div>
          {Boolean(dim) && <div className="mg-page-shade" style={`opacity: ${dim / 100}`} />}
        </div>
      )}
      {effectImage && (
        <div className={buildClassName('mg-page-effect', isStill && 'mg-page-still')}>
          <div style={`background-image: ${effectImage}`} />
          <div style={`background-image: ${effectImage}`} />
        </div>
      )}
    </div>
  );
};

export default memo(LookPage);
