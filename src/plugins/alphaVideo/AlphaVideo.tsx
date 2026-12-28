import type { ElementRef } from '../../lib/teact/teact';
import { memo, useEffect, useRef } from '../../lib/teact/teact';

import { startAlphaVideo } from './player';

import useLastCallback from '../../hooks/useLastCallback';

type OwnProps = {
  ref: ElementRef<HTMLCanvasElement>;
  // A canvas can be handed over only once, so another video or side needs another component
  url: string;
  side: number;
  loopLimit?: number;
  canPlay: boolean;
  className?: string;
  style?: string;
  onReady: NoneToVoidFunction;
  onBroken: NoneToVoidFunction;
  onEnded?: AnyToVoidFunction;
};

const AlphaVideo = ({
  ref, url, side, loopLimit, canPlay, className, style, onReady, onBroken, onEnded,
}: OwnProps) => {
  const playerRef = useRef<ReturnType<typeof startAlphaVideo>>();
  const handleEnded = useLastCallback(() => onEnded?.());

  useEffect(() => {
    const player = startAlphaVideo(ref.current!, { url, side, loopLimit }, {
      ready: onReady, failed: onBroken, ended: handleEnded,
    });
    playerRef.current = player;
    return player.stop;
    // eslint-disable-next-line react-hooks-static-deps/exhaustive-deps
  }, []);

  useEffect(() => {
    playerRef.current!.toggle(canPlay);
  }, [canPlay]);

  return <canvas ref={ref} className={className} style={style} />;
};

export default memo(AlphaVideo);
