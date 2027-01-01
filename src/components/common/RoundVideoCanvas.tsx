import { memo, useEffect, useRef, useState } from '../../lib/teact/teact';

import type { ApiRoundVideoEvent } from '../../api/types';

import requestVideoFrame from '../../util/requestVideoFrame';
import { forEachOutlinePoint } from '../../util/roundVideo/shapes';
import {
  buildRoundVideoTimeline, getIsTimelineStatic, getRoundVideoLayers, type RoundVideoTimeline,
} from '../../util/roundVideo/timeline';
import { fetchVideoTimescale } from '../../util/roundVideo/timescale';

type OwnProps = {
  events: ApiRoundVideoEvent[];
  src?: string;
  // The element changes together with it
  sourceKey: string;
  size: number;
  className?: string;
  getVideo: () => HTMLVideoElement | undefined;
};

const REDRAW_EVENTS = ['loadeddata', 'seeked'];

const RoundVideoCanvas = ({
  events,
  src,
  sourceKey,
  size,
  className,
  getVideo,
}: OwnProps) => {
  const ref = useRef<HTMLCanvasElement>();
  const [timescale, setTimescale] = useState<number | undefined>();

  useEffect(() => {
    if (!src || getIsTimelineStatic(events)) return undefined;

    let isCancelled = false;
    void fetchVideoTimescale(src).then((newTimescale) => {
      if (!isCancelled) setTimescale(newTimescale);
    });

    return () => {
      isCancelled = true;
    };
  }, [events, src]);

  useEffect(() => {
    const video = getVideo();
    if (!video || !src) return undefined;

    let timeline: RoundVideoTimeline | undefined;
    let cancelFrame: NoneToVoidFunction | undefined;

    const draw = () => {
      const { videoWidth, videoHeight } = video;
      if (!videoWidth || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;

      timeline ||= buildRoundVideoTimeline(events, videoWidth, videoHeight, timescale);
      drawLayers(ref.current!, video, timeline);
    };

    const drawNext = () => {
      draw();
      cancelFrame = requestVideoFrame(video, drawNext);
    };

    drawNext();
    REDRAW_EVENTS.forEach((name) => video.addEventListener(name, draw));

    return () => {
      cancelFrame?.();
      REDRAW_EVENTS.forEach((name) => video.removeEventListener(name, draw));
    };
  }, [events, getVideo, sourceKey, src, timescale]);

  return <canvas ref={ref} className={className} width={size} height={size} />;
};

function drawLayers(canvas: HTMLCanvasElement, video: HTMLVideoElement, timeline: RoundVideoTimeline) {
  const ctx = canvas.getContext('2d')!;
  const side = canvas.width;
  ctx.clearRect(0, 0, side, side);

  getRoundVideoLayers(timeline, video.currentTime).forEach(({ source, place, radii }) => {
    const size = place.size * side;
    const centerX = place.x * side;
    const centerY = place.y * side;

    ctx.save();
    ctx.beginPath();
    forEachOutlinePoint(radii, centerX, centerY, size, (x, y) => ctx.lineTo(x, y));
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(
      video, source.x, source.y, source.size, source.size, centerX - size / 2, centerY - size / 2, size, size,
    );
    ctx.restore();
  });
}

export default memo(RoundVideoCanvas);
