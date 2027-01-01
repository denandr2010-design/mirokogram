import type { ApiRoundVideoEvent, ApiRoundVideoShape } from '../../api/types';

const SAMPLES = 180;
const FULL_TURN = Math.PI * 2;
const TOP_SAMPLE = SAMPLES * 3 / 4;
const HEART_STEPS = 4000;
const HEART_INFLATION = 0.48;
const HEART_SIZE = 0.96;
const HEART_ROUNDING = 6;
const HEXAGON_ROUNDING = 6;
const SQUIRCLE_POWER = 3.5;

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

/** All shapes have the same number of points, so a transition between them is smooth */
export function getShapeClipPath(shape: ApiRoundVideoShape) {
  const points: string[] = [];
  forEachOutlinePoint(getShapeRadii(shape), 50, 50, 100, (x, y) => points.push(`${x.toFixed(2)}% ${y.toFixed(2)}%`));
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
      return fitRadii(smoothRadii(
        buildHeartRadii().map((radius) => HEART_INFLATION + (1 - HEART_INFLATION) * radius), HEART_ROUNDING,
      ), HEART_SIZE);
    case 'hexagon':
      return fitRadii(smoothRadii(sampleRadii(getHexagonRadius), HEXAGON_ROUNDING));
    case 'squircle':
      return fitRadii(sampleRadii(getSquircleRadius));
    default:
      return sampleRadii(() => 1);
  }
}

function sampleRadii(getRadius: (angle: number) => number) {
  return Array.from({ length: SAMPLES }, (_, i) => getRadius(i / SAMPLES * FULL_TURN));
}

function getHexagonRadius(angle: number) {
  const side = FULL_TURN / 6;
  // Flat sides are on the left and on the right, a corner is at the top
  const fromSideMiddle = ((angle + side / 2) % side) - side / 2;
  return 1 / Math.cos(fromSideMiddle);
}

function getSquircleRadius(angle: number) {
  return (Math.abs(Math.cos(angle)) ** SQUIRCLE_POWER + Math.abs(Math.sin(angle)) ** SQUIRCLE_POWER)
    ** (-1 / SQUIRCLE_POWER);
}

function buildHeartRadii() {
  const points = Array.from({ length: HEART_STEPS }, (_, i) => {
    const t = i / HEART_STEPS * FULL_TURN;
    return {
      x: 16 * Math.sin(t) ** 3,
      y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
    };
  });
  const centerY = getCenterY(points);
  const radii = new Array<number>(SAMPLES).fill(0);
  points.forEach(({ x, y }) => {
    const angle = Math.atan2(y - centerY, x);
    const sample = (Math.round(angle / FULL_TURN * SAMPLES) + SAMPLES) % SAMPLES;
    radii[sample] = Math.max(radii[sample], Math.hypot(x, y - centerY));
  });
  return fitRadii(radii);
}

function getCenterY(points: { x: number; y: number }[]) {
  let area = 0;
  let moment = 0;
  points.forEach((point, i) => {
    const next = points[(i + 1) % points.length];
    const cross = point.x * next.y - next.x * point.y;
    area += cross;
    moment += (point.y + next.y) * cross;
  });
  return moment / (3 * area);
}

function smoothRadii(radii: number[], reach: number) {
  return radii.map((_, i) => {
    let sum = 0;
    for (let offset = -reach; offset <= reach; offset++) {
      sum += radii[(i + offset + SAMPLES) % SAMPLES];
    }
    return sum / (reach * 2 + 1);
  });
}

function fitRadii(radii: number[], size = 1) {
  const max = Math.max(...radii);
  return radii.map((radius) => radius / max * size);
}
