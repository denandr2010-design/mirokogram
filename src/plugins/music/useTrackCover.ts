import { useEffect, useState } from '../../lib/teact/teact';

import type { ApiAudio } from '../../api/types';

import { getMediaHash } from '../../global/helpers';
import { getExternalMediaUrl, getRegisteredCover, isExternalAudio } from './externalMedia';
import { loadExternalCover } from './library';

import useMedia from '../../hooks/useMedia';

export default function useTrackCover(audio?: ApiAudio) {
  const hash = audio && getMediaHash(audio, 'pictogram');
  const isExternal = Boolean(audio && isExternalAudio(audio.id));
  const registeredCover = audio && getRegisteredCover(audio.id);
  const telegramCover = useMedia(!isExternal && !registeredCover && hash);
  const [externalCover, setExternalCover] = useState<{ hash: string; url?: string }>();

  useEffect(() => {
    const url = isExternal && hash ? getExternalMediaUrl(hash) : undefined;
    if (!url || !hash) return undefined;
    let isGone = false;
    void loadExternalCover(url).then((blobUrl) => {
      if (!isGone) setExternalCover({ hash, url: blobUrl });
    });
    return () => {
      isGone = true;
    };
  }, [isExternal, hash]);

  if (!isExternal) return registeredCover || telegramCover;
  return externalCover?.hash === hash ? externalCover?.url : undefined;
}
