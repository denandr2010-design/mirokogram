import { memo } from '../../../lib/teact/teact';

import type { TelegramPhoto } from '../../../plugins/telegramPhotos';

import { getMediaHash } from '../../../global/helpers';

import useMedia from '../../../hooks/useMedia';

type OwnProps = {
  photo: TelegramPhoto;
};

const TelegramPhotoThumb = ({ photo: { media, isVideo } }: OwnProps) => {
  const url = useMedia(getMediaHash(media, isVideo ? 'pictogram' : 'preview'));

  return (
    <img src={url || media.blobUrl || media.thumbnail?.dataUri} alt="" loading="lazy" draggable={false} />
  );
};

export default memo(TelegramPhotoThumb);
