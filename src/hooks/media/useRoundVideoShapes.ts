import { useEffect, useState } from '../../lib/teact/teact';

import type { ApiVideo } from '../../api/types';
import type { RoundVideoShapeNote } from '../../util/roundVideo/shapeNote';

import { fetchShapeNote } from '../../util/roundVideo/shapeNote';

/** The shapes of a round video from its file, or else from its message */
export default function useRoundVideoShapes(video?: ApiVideo, src?: string) {
  const [loaded, setLoaded] = useState<{ src: string; note?: RoundVideoShapeNote } | undefined>();
  const shouldRead = Boolean(video?.isRound);

  useEffect(() => {
    if (!shouldRead || !src) return undefined;

    let isCancelled = false;
    void fetchShapeNote(src, video?.size).then((note) => {
      if (!isCancelled) setLoaded({ src, note });
    });

    return () => {
      isCancelled = true;
    };
  }, [shouldRead, src, video?.size]);

  const note = shouldRead && loaded?.src === src ? loaded?.note : undefined;
  return {
    roundEvents: note?.events || video?.roundEvents,
    areShapesNoted: Boolean(note),
    areShapesCut: note?.areShapesCut,
  };
}
