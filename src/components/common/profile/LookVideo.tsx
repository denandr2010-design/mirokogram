import type { ElementRef } from '../../../lib/teact/teact';
import { memo, useEffect } from '../../../lib/teact/teact';

import { getSharedVideoUrl, subscribeToLooks } from '../../../plugins/looks/sharedLooks';
import { getOwnVideoUrl, subscribeToOwnMedia } from '../../../plugins/profileLook';

import useForceUpdate from '../../../hooks/useForceUpdate';

type OwnProps = {
  kind: 'banner' | 'frame';
  // Without it the look is the user's own
  userId?: string;
  ref?: ElementRef<HTMLVideoElement>;
};

const LookVideo = ({ kind, userId, ref }: OwnProps) => {
  const forceUpdate = useForceUpdate();
  const url = userId ? getSharedVideoUrl(userId, kind) : getOwnVideoUrl(kind);

  useEffect(() => (
    userId ? subscribeToLooks(forceUpdate) : subscribeToOwnMedia(forceUpdate)
  ), [userId, forceUpdate]);

  if (!url) return undefined;

  return (
    <video
      key={url}
      ref={ref}
      className="mg-ownVideo"
      src={url}
      muted
      autoPlay
      loop
      playsInline
      disablePictureInPicture
    />
  );
};

export default memo(LookVideo);
