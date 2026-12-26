import { clamp } from '../../../util/math';

// The bar in units of a design where it is 58 high. The selected tab is wider than the others, and tabs trade that
// width while the pill passes from one to another

export const BAR_HEIGHT = 58;
export const PILL_WIDTH = 67;
export const BUTTON_SIZE = 52;
export const BUTTON_GAP = 8;
export const MORPH_DURATION = 520;

const BAR_PADDING = 3;
const TAB_WIDTH = 45;
const CAP_RADIUS = BAR_HEIGHT / 2;
const MIDDLE = BAR_HEIGHT / 2;
const BUTTON_TOP = (BAR_HEIGHT - BUTTON_SIZE) / 2;
const BUTTON_RADIUS = 17;
const MORPH_STEPS = 30;
const MORPH_BULGE = 6.5;
const MORPH_ROOT = 72;
const GLOW_WIDTH = 60;
const CURVE = 0.55;

export type PillGeometry = { count: number; tabWidth: number; width: number };

export function buildGeometry(count: number, available: number): PillGeometry {
  const tabWidth = Math.min(TAB_WIDTH, (available - PILL_WIDTH - BAR_PADDING * 2) / Math.max(count - 1, 1));
  return { count, tabWidth, width: BAR_PADDING * 2 + PILL_WIDTH + tabWidth * (count - 1) };
}

export const NO_TAB = -1;

export function getPillX({ tabWidth }: PillGeometry, position: number) {
  return BAR_PADDING + Math.max(0, position) * tabWidth;
}

/** How much of the pill a tab has: 1 when it is selected */
export function getShare(index: number, position: number) {
  return Math.max(0, 1 - Math.abs(index - position));
}

export function getTabCenter({ tabWidth }: PillGeometry, index: number, position: number) {
  const extra = PILL_WIDTH - tabWidth;
  // Without a selected tab the width of the pill is left at both ends
  let before = Math.max(0, -position) / 2;
  for (let i = 0; i < index; i++) before += getShare(i, position);
  return BAR_PADDING + tabWidth * (index + 0.5) + extra * (before + getShare(index, position) / 2);
}

export function getIndexAt(geometry: PillGeometry, x: number, position: number) {
  let closest = 0;
  for (let i = 1; i < geometry.count; i++) {
    const getDistance = (index: number) => Math.abs(getTabCenter(geometry, index, position) - x);
    if (getDistance(i) < getDistance(closest)) closest = i;
  }
  return closest;
}

export function getPositionAt({ tabWidth, count }: PillGeometry, x: number) {
  return clamp((x - BAR_PADDING - PILL_WIDTH / 2) / tabWidth, 0, count - 1);
}

/** The button flows out of the end of the bar as a drop, pulls a neck behind it and comes off */
export function buildMorph({ width }: PillGeometry, unit: number) {
  const px = (value: number) => `${(value * unit).toFixed(2)}px`;
  const steps = Array.from({ length: MORPH_STEPS + 1 }, (_, index) => {
    const time = index / MORPH_STEPS;
    const path = 1 - (1 - time) ** 2.2;
    const travel = BUTTON_SIZE + BUTTON_GAP;
    const left = width - BUTTON_SIZE + travel * path;
    const bulge = MORPH_BULGE * Math.sin(Math.PI * Math.min(1, time / 0.72));
    const pinch = smooth((time - 0.42) / 0.34);
    return {
      offset: time,
      stage: { transform: `translate3d(${px(-travel / 2 * path)}, 0, 0)` },
      button: {
        transform: `translate3d(${px(left - width)}, 0, 0)`,
        opacity: smooth((time - 0.6) / 0.14),
      },
      icon: { opacity: smooth((time - 0.62) / 0.3), transform: `scale(${0.7 + 0.3 * smooth((time - 0.55) / 0.4)})` },
      drop: {
        clipPath: `path("${buildDrop(width, left, bulge, pinch, unit)}")`,
        opacity: Math.min(1, time / 0.3) * (1 - smooth((time - 0.8) / 0.08)),
        ...buildGlow(left, smooth((time - 0.2) / 0.5), pinch, unit),
      },
    };
  });
  const pick = <T extends 'stage' | 'button' | 'icon' | 'drop'>(key: T) => (
    steps.map((step) => ({ offset: step.offset, ...step[key] }))
  );
  return { stage: pick('stage'), button: pick('button'), icon: pick('icon'), drop: pick('drop') };
}

// The light spreads into the bar from the drop and leaves together with it
function buildGlow(left: number, share: number, pinch: number, unit: number) {
  const width = mix(GLOW_WIDTH, 6, share);
  const start = left + mix(BUTTON_SIZE * 0.6, 4, share);
  const px = (value: number) => `${(value * unit).toFixed(2)}px`;
  return {
    backgroundPosition: `${px(start - 0.5)} 0, ${px(start - width)} 0, ${px((MORPH_ROOT - CAP_RADIUS) * pinch)} 0`,
    backgroundSize: `${px(BUTTON_SIZE * 2)} 100%, ${px(width)} 100%, 100% 100%`,
  };
}

function buildDrop(width: number, left: number, bulge: number, pinch: number, unit: number) {
  // The layer is higher than the bar by the bulge
  const at = (x: number, y: number) => `${(x * unit).toFixed(2)} ${((y + BUTTON_SIZE / 2) * unit).toFixed(2)}`;
  const start = mix(width - MORPH_ROOT, width - CAP_RADIUS, pinch);
  const right = left + BUTTON_SIZE;
  const top = BUTTON_TOP - bulge;
  const radius = mix(BUTTON_SIZE / 2, BUTTON_RADIUS, pinch);
  const corner = left + mix(4, BUTTON_RADIUS, pinch);
  const neckX = mix((start + corner) / 2, (width + left) / 2, pinch);
  const neckY = mix(top / 2, MIDDLE, pinch);
  const end = right - radius;
  const side = top + radius;

  const build = (flip: (y: number) => number) => {
    const point = (x: number, y: number) => at(x, flip(y));
    return {
      start: point(start, 0),
      neck: point(neckX, neckY),
      startOut: point(start + CURVE * (neckX - start), 0),
      neckIn: point(neckX - (1 - pinch) * 0.45 * (neckX - start), neckY - pinch * CURVE * CAP_RADIUS),
      neckOut: point(neckX + (1 - pinch) * 0.45 * (corner - neckX), neckY - pinch * CURVE * BUTTON_SIZE / 2),
      cornerIn: point(corner - CURVE * (corner - neckX), top),
      corner: point(corner, top),
      end: point(end, top),
      endOut: point(end + radius * CURVE, top),
      sideIn: point(right, side - radius * CURVE),
      side: point(right, side),
    };
  };
  const a = build((y) => y);
  const b = build((y) => BAR_HEIGHT - y);
  return `M${a.start}C${a.startOut} ${a.neckIn} ${a.neck}C${a.neckOut} ${a.cornerIn} ${a.corner}L${a.end}`
    + `C${a.endOut} ${a.sideIn} ${a.side}L${b.side}C${b.sideIn} ${b.endOut} ${b.end}L${b.corner}`
    + `C${b.cornerIn} ${b.neckOut} ${b.neck}C${b.neckIn} ${b.startOut} ${b.start}Z`;
}

function mix(from: number, to: number, share: number) {
  return from + (to - from) * share;
}

function smooth(value: number) {
  const x = clamp(value, 0, 1);
  return x * x * (3 - 2 * x);
}
