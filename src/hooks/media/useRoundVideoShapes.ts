import { useEffect, useState } from '../../lib/teact/teact';

import type { ApiRoundVideoEvent, ApiVideo } from '../../api/types';

import { fetchCutShapes } from '../../util/roundVideo/cutShapes';

type CutShapes = {
  src: string;
  events?: ApiRoundVideoEvent[];
};

/** The shapes of a round video from its file, or else from its message */
export default function useRoundVideoShapes(video?: ApiVideo, src?: string) {
  const [cutShapes, setCutShapes] = useState<CutShapes | undefined>();
  const shouldRead = Boolean(video?.isRound);

  useEffect(() => {
    if (!shouldRead || !src) return undefined;

    let isCancelled = false;
    void fetchCutShapes(src, video?.size).then((events) => {
      if (!isCancelled) setCutShapes({ src, events });
    });

    return () => {
      isCancelled = true;
    };
  }, [shouldRead, src, video?.size]);

  const cutEvents = shouldRead && cutShapes?.src === src ? cutShapes?.events : undefined;
  return { roundEvents: cutEvents || video?.roundEvents, areShapesCut: Boolean(cutEvents) };
}
