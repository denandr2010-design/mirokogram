import type { ApiRoundVideoEvent, ApiRoundVideoShape } from '../../api/types';

const SAMPLES = 180;
const FULL_TURN = Math.PI * 2;
const TOP_SAMPLE = SAMPLES * 3 / 4;
const BOTTOM_SAMPLE = SAMPLES / 4;
const OUTLINE_STEPS = 2000;
const ARC_REACH = 9;
const ARC_DISTANCE = 1.12;
const SQUIRCLE_RADIUS = 0.93;
const SQUIRCLE_POWER = 3.6;
// Rounded corners: a smaller shape with a circle drawn along its outline
const HEXAGON_RADIUS = 0.79;
const HEXAGON_ROUNDING = 0.27;
// The right half from the notch to the tip, as Bezier curves
const HEART_CURVES: [number, number][][] = [
  [[0, -0.75], [0.1, -0.75], [0.17, -0.84], [0.4, -0.84]],
  [[0.4, -0.84], [0.76, -0.84], [1.05, -0.56], [1.05, -0.12]],
  [[1.05, -0.12], [1.05, 0.42], [0.55, 0.78], [0.24, 0.98]],
  [[0.24, 0.98], [0.13, 1.05], [0.07, 1.06], [0, 1.06]],
];

// What is around a cut shape must not show at the edge in apps that cut it once more
export const CUT_MARGIN = 1.015;
// Other apps cut the edge of the circle off, and a shape has to stay away from it
const CUT_INSET = 0.08;
const CUT_INSET_REACH = 0.05;

/** No shape reaches further from the center than this, 1 is the circle */
export const MAX_SHAPE_REACH = 1.1;

/** Distances to the outline for evenly spaced rays from the center, clockwise from the right, 1 is the circle */
export type ShapeRadii = readonly number[];

const radiiByShape = new Map<ApiRoundVideoShape, ShapeRadii>();

export function getShapeRadii(shape: ApiRoundVideoShape) {
  let radii = radiiByShape.get(shape);
  if (!radii) {
    radii = buildShapeRadii(shape);
    radiiByShape.set(shape, radii);
  }
  return radii;
}

export function mixRadii(from: ShapeRadii, to: ShapeRadii, progress: number): ShapeRadii {
  if (from === to || progress >= 1) return to;
  return from.map((radius, i) => radius + (to[i] - radius) * progress);
}

/** Starts at the top, so a progress line can be drawn with the same outline */
export function forEachOutlinePoint(
  radii: ShapeRadii, centerX: number, centerY: number, size: number, callback: (x: number, y: number) => void,
) {
  for (let i = 0; i < SAMPLES; i++) {
    const sample = (TOP_SAMPLE + i) % SAMPLES;
    const angle = sample / SAMPLES * FULL_TURN;
    const distance = radii[sample] * size / 2;
    callback(centerX + Math.cos(angle) * distance, centerY + Math.sin(angle) * distance);
  }
}

function buildOutlinePath(radii: ShapeRadii, center: number, size: number) {
  const points: string[] = [];
  forEachOutlinePoint(radii, center, center, size, (x, y) => points.push(`${x.toFixed(2)} ${y.toFixed(2)}`));
  return `M${points.join('L')}Z`;
}

export function getShapePath(shape: ApiRoundVideoShape, center: number, size: number) {
  return buildOutlinePath(getShapeRadii(shape), center, size);
}

/** How much the picture has to be enlarged to fill the shape */
export function getShapeReach(radii: ShapeRadii) {
  return Math.max(1, ...radii.map((radius, i) => {
    const angle = i / SAMPLES * FULL_TURN;
    return radius * Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
  }));
}

/** The size of a shape that is cut out of the picture itself and has to stay inside the circle */
export function getCutShapeScale(radii: ShapeRadii) {
  const reach = Math.max(1, ...radii);
  // The circle has nothing around it to cut, and the inset comes gradually with another shape
  return 1 / (reach * (1 + CUT_INSET * Math.min((reach - 1) / CUT_INSET_REACH, 1)));
}

/** A line under the shape that repeats its bottom, from left to right */
export function getShapeArcPath(shape: ApiRoundVideoShape, center: number, size: number) {
  const radii = getShapeRadii(shape);
  const points: string[] = [];
  for (let sample = BOTTOM_SAMPLE + ARC_REACH; sample >= BOTTOM_SAMPLE - ARC_REACH; sample--) {
    const angle = sample / SAMPLES * FULL_TURN;
    const distance = radii[sample] * ARC_DISTANCE * size / 2;
    const x = center + Math.cos(angle) * distance;
    const y = center + Math.sin(angle) * distance;
    points.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return `M${points.join('L')}`;
}

/**
 * All shapes have the same number of points, so a transition between them is smooth.
 * The element is larger than the circle by `MAX_SHAPE_REACH`.
 */
export function getShapeClipPath(shape: ApiRoundVideoShape) {
  const points: string[] = [];
  forEachOutlinePoint(getShapeRadii(shape), 50, 50, 100 / MAX_SHAPE_REACH, (x, y) => {
    points.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`);
  });
  return `polygon(${points.join(',')})`;
}

/** The ring around a video of another shape than the circle, or nothing for the circle */
export function getRingPath(events: ApiRoundVideoEvent[] | undefined, center: number, size: number) {
  const firstShape = events?.find((event) => event.type === 'shape');
  if (!firstShape || firstShape.shape === 'circle') return undefined;
  return getShapePath(firstShape.shape, center, size);
}

export function getRingPathPoint(path: SVGPathElement, progress: number) {
  return path.getPointAtLength(path.getTotalLength() * progress);
}

function buildShapeRadii(shape: ApiRoundVideoShape) {
  switch (shape) {
    case 'heart':
      return readOutlineRadii(getHeartPoint);
    case 'hexagon':
      return readOutlineRadii(getHexagonPoint);
    case 'squircle':
      return sampleRadii(getSquircleRadius);
    default:
      return sampleRadii(() => 1);
  }
}

function sampleRadii(getRadius: (angle: number) => number) {
  return Array.from({ length: SAMPLES }, (_, i) => getRadius(i / SAMPLES * FULL_TURN));
}

function getSquircleRadius(angle: number) {
  return SQUIRCLE_RADIUS * (Math.abs(Math.cos(angle)) ** SQUIRCLE_POWER + Math.abs(Math.sin(angle)) ** SQUIRCLE_POWER)
    ** (-1 / SQUIRCLE_POWER);
}

/** Every getter goes around the outline clockwise from the top, `progress` is from 0 to 1 */
function readOutlineRadii(getPoint: (progress: number) => [number, number]) {
  const points = Array.from({ length: OUTLINE_STEPS }, (_, i) => {
    const [x, y] = getPoint(i / OUTLINE_STEPS);
    return { turn: (Math.atan2(y, x) / FULL_TURN + 1) % 1, radius: Math.hypot(x, y) };
  }).sort((a, b) => a.turn - b.turn);

  return Array.from({ length: SAMPLES }, (_, i) => {
    const next = points.findIndex(({ turn }) => turn >= i / SAMPLES);
    return points[Math.max(next, 0)].radius;
  });
}

function getHeartPoint(progress: number): [number, number] {
  const isLeft = progress >= 0.5;
  const position = (isLeft ? 1 - progress : progress) * 2 * HEART_CURVES.length;
  const index = Math.min(Math.floor(position), HEART_CURVES.length - 1);
  const t = position - index;
  const weights = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t ** 2 * (1 - t), t ** 3];
  const [x, y] = [0, 1].map((axis) => (
    HEART_CURVES[index].reduce((sum, point, i) => sum + point[axis] * weights[i], 0)
  ));
  return [isLeft ? -x : x, y];
}

function getHexagonPoint(progress: number): [number, number] {
  // Every corner and the side after it take a sixth: a half for the arc of the corner and a half for the side
  const position = progress * 6;
  const corner = Math.floor(position);
  const part = (position - corner) * 2;
  const turn = FULL_TURN / 6;
  const cornerAngle = corner * turn - FULL_TURN / 4;
  const normal = cornerAngle + (Math.min(part, 1) - 0.5) * turn;
  const side = Math.max(part - 1, 0);
  const nextAngle = cornerAngle + turn;
  const along = (getAxis: (angle: number) => number) => (
    HEXAGON_RADIUS * ((1 - side) * getAxis(cornerAngle) + side * getAxis(nextAngle))
    + HEXAGON_ROUNDING * getAxis(normal)
  );
  return [along(Math.cos), along(Math.sin)];
}
