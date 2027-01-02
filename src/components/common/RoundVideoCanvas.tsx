import { memo, useEffect, useRef, useState } from '../../lib/teact/teact';

import type { ApiRoundVideoEvent } from '../../api/types';

import buildClassName from '../../util/buildClassName';
import requestVideoFrame from '../../util/requestVideoFrame';
import { SHAPE_NOTE_TIMESCALE } from '../../util/roundVideo/shapeNote';
import { forEachOutlinePoint, getCutShapeScale, getShapeReach } from '../../util/roundVideo/shapes';
import {
  buildRoundVideoTimeline, getIsTimelineStatic, getRoundVideoLayers, type RoundVideoTimeline,
} from '../../util/roundVideo/timeline';
import { fetchVideoTimescale } from '../../util/roundVideo/timescale';

import styles from './RoundVideoCanvas.module.scss';

type OwnProps = {
  events: ApiRoundVideoEvent[];
  src?: string;
  // The element changes together with it
  sourceKey: string;
  size: number;
  // The events are from the file, and not from the message
  areShapesNoted?: boolean;
  // The picture has the shapes too, and nothing around them
  areShapesCut?: boolean;
  className?: string;
  getVideo: () => HTMLVideoElement | undefined;
};

const REDRAW_EVENTS = ['loadeddata', 'seeked'];
// Passing around each other, the cameras go over the edge. The same is in the styles.
const CANVAS_REACH = 1.24;
const BORDER_WIDTH = 0.005;
const SHADOW_BLUR = 0.05;
const SHADOW_COLOR = 'rgba(0, 0, 0, 0.45)';

const RoundVideoCanvas = ({
  events,
  src,
  sourceKey,
  size,
  areShapesNoted,
  areShapesCut,
  className,
  getVideo,
}: OwnProps) => {
  const ref = useRef<HTMLCanvasElement>();
  const [timescale, setTimescale] = useState<number | undefined>();

  useEffect(() => {
    if (!src || areShapesNoted || getIsTimelineStatic(events)) return undefined;

    let isCancelled = false;
    void fetchVideoTimescale(src).then((newTimescale) => {
      if (!isCancelled) setTimescale(newTimescale);
    });

    return () => {
      isCancelled = true;
    };
  }, [areShapesNoted, events, src]);

  useEffect(() => {
    const video = getVideo();
    if (!video || !src) return undefined;

    let timeline: RoundVideoTimeline | undefined;
    let cancelFrame: NoneToVoidFunction | undefined;

    const draw = () => {
      const { videoWidth, videoHeight } = video;
      if (!videoWidth || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;

      timeline ||= buildRoundVideoTimeline(
        events, videoWidth, videoHeight, areShapesNoted ? SHAPE_NOTE_TIMESCALE : timescale,
      );
      drawLayers(ref.current!, video, timeline, areShapesCut);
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
  }, [areShapesCut, areShapesNoted, events, getVideo, sourceKey, src, timescale]);

  const fullSize = Math.round(size * CANVAS_REACH);

  return <canvas ref={ref} className={buildClassName(styles.root, className)} width={fullSize} height={fullSize} />;
};

function drawLayers(
  canvas: HTMLCanvasElement, video: HTMLVideoElement, timeline: RoundVideoTimeline, areShapesCut?: boolean,
) {
  const ctx = canvas.getContext('2d')!;
  const side = canvas.width / CANVAS_REACH;
  const offset = (canvas.width - side) / 2;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  getRoundVideoLayers(timeline, video.currentTime).forEach(({
    source, place, radii, isWindow,
  }) => {
    const size = place.size * side;
    const centerX = offset + place.x * side;
    const centerY = offset + place.y * side;
    const pictureSize = areShapesCut ? size / getCutShapeScale(radii) : size * getShapeReach(radii);

    ctx.save();
    ctx.beginPath();
    forEachOutlinePoint(radii, centerX, centerY, size, (x, y) => ctx.lineTo(x, y));
    ctx.closePath();
    if (isWindow) {
      ctx.shadowColor = SHADOW_COLOR;
      ctx.shadowBlur = side * SHADOW_BLUR;
      ctx.fill();
      ctx.shadowColor = 'transparent';
    }

    ctx.save();
    ctx.clip();
    ctx.drawImage(
      video, source.x, source.y, source.size, source.size,
      centerX - pictureSize / 2, centerY - pictureSize / 2, pictureSize, pictureSize,
    );
    ctx.restore();

    // The light falls from the top left
    const border = ctx.createLinearGradient(
      centerX - size / 2, centerY - size / 2, centerX + size / 2, centerY + size / 2,
    );
    border.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    border.addColorStop(0.5, 'rgba(255, 255, 255, 0.12)');
    border.addColorStop(1, 'rgba(255, 255, 255, 0.35)');
    ctx.strokeStyle = border;
    ctx.lineWidth = side * BORDER_WIDTH;
    ctx.stroke();
    ctx.restore();
  });
}

export default memo(RoundVideoCanvas);
