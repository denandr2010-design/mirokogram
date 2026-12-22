import { memo, useEffect } from '../../../lib/teact/teact';

import { getOwnVideoUrl, type OwnMediaKind, subscribeToOwnMedia } from '../../../plugins/profileLook';

import useForceUpdate from '../../../hooks/useForceUpdate';

type OwnProps = {
  kind: OwnMediaKind;
};

const OwnProfileVideo = ({ kind }: OwnProps) => {
  const forceUpdate = useForceUpdate();
  const url = getOwnVideoUrl(kind);

  useEffect(() => subscribeToOwnMedia(forceUpdate), [forceUpdate]);

  if (!url) return undefined;

  return (
    <video key={url} className="mg-ownVideo" src={url} muted autoPlay loop playsInline disablePictureInPicture />
  );
};

export default memo(OwnProfileVideo);
