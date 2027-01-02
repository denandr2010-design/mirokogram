import type { ApiRoundVideoEvent, ApiRoundVideoRect, ApiRoundVideoShape } from '../../api/types';

import { clamp, lerp } from '../math';
import { getShapeRadii, mixRadii, type ShapeRadii } from './shapes';

const TRANSITION_DURATION = 0.3;
const SWAP_DURATION = 0.44;
const RECT_SCALE = 10;
const WINDOW_SIZE = 0.36;
const WINDOW_DISTANCE = 0.45;
const HIDDEN_WINDOW_DISTANCE = 0.56;
const SHOW_DURATION = 0.34;
const SHOW_OVERSHOOT = 1.4;
const MAIN_PLACE: Place = { x: 0.5, y: 0.5, size: 1 };
const CIRCLE = getShapeRadii('circle');
// The cameras pass around each other clockwise. Places are for the window in the top right corner: one camera leaves
// the middle for the corner, and the other one goes the other way
const TO_WINDOW: [x: number, y: number, size: number][] = [
  [0, 0, 1], [-0.03, -0.005, 0.96], [-0.13, -0.02, 0.8], [-0.18, -0.085, 0.64], [-0.2, -0.14, 0.54],
  [-0.18, -0.184, 0.46], [-0.134, -0.215, 0.4], [-0.05, -0.25, 0.365], [0.04, -0.275, 0.355], [0.14, -0.295, 0.355],
  [0.23, -0.31, 0.36], [0.29, -0.317, 0.36], [0.318, -0.318, 0.36],
];
const TO_MIDDLE: [x: number, y: number, size: number][] = [
  [0.318, -0.318, 0.36], [0.31, -0.27, 0.36], [0.28, -0.11, 0.355], [0.255, 0.03, 0.36], [0.22, 0.13, 0.4],
  [0.18, 0.184, 0.46], [0.148, 0.2, 0.54], [0.112, 0.2, 0.64], [0.08, 0.18, 0.75], [0.045, 0.145, 0.86],
  [0.02, 0.09, 0.95], [0.007, 0.03, 0.99], [0, 0, 1],
];

type Place = {
  x: number;
  y: number;
  size: number;
};

type Source = {
  x: number;
  y: number;
  size: number;
};

/** One of the cameras: a square of the frame in pixels and its place in the message, where 1 is the whole side */
export type RoundVideoLayer = {
  source: Source;
  place: Place;
  radii: ShapeRadii;
  isWindow: boolean;
};

type State = {
  primary?: Source;
  secondary?: Source;
  isSwapped?: boolean;
  hasWindow?: boolean;
  radii: ShapeRadii;
  window: { x: number; y: number };
};

type Step = {
  time: number;
  duration: number;
  state: State;
};

export type RoundVideoTimeline = Step[];

export type RoundVideoShapeChange = {
  shape: ApiRoundVideoShape;
  elapsedMs: number;
};

/** The same transition as the one in a timeline of these changes */
export function getChangedRadii(changes: RoundVideoShapeChange[], elapsedMs: number) {
  const index = Math.max(changes.findLastIndex((change) => change.elapsedMs <= elapsedMs), 0);
  const radii = getShapeRadii(changes[index].shape);
  if (!index) return radii;

  const progress = clamp((elapsedMs - changes[index].elapsedMs) / 1000 / TRANSITION_DURATION, 0, 1);
  return mixRadii(getShapeRadii(changes[index - 1].shape), radii, ease(progress));
}

export function getIsTimelineStatic(events: ApiRoundVideoEvent[]) {
  return events.every(({ pts }) => pts <= 0);
}

export function buildRoundVideoTimeline(
  events: ApiRoundVideoEvent[], frameWidth: number, frameHeight: number, timescale?: number,
): RoundVideoTimeline {
  const side = Math.min(frameWidth, frameHeight);
  let state: State = {
    primary: { x: (frameWidth - side) / 2, y: (frameHeight - side) / 2, size: side },
    radii: CIRCLE,
    window: getCorner(),
  };
  const steps: RoundVideoTimeline = [{ time: 0, duration: 0, state }];

  [...events].sort((a, b) => a.pts - b.pts).forEach((event) => {
    if (event.pts > 0 && !timescale) return;

    const isSwap = event.type === 'layout' && Boolean(event.isSwapped) !== Boolean(state.isSwapped);
    state = applyEvent(state, event);
    steps.push({
      time: event.pts > 0 ? event.pts / timescale! : 0,
      duration: event.isInstant ? 0 : getDuration(event, isSwap),
      state,
    });
  });

  return steps;
}

function getDuration(event: ApiRoundVideoEvent, isSwap: boolean) {
  if (isSwap) return SWAP_DURATION;
  return event.type === 'layout' ? SHOW_DURATION : TRANSITION_DURATION;
}

/** What is under comes first */
export function getRoundVideoLayers(timeline: RoundVideoTimeline, time: number): RoundVideoLayer[] {
  let index = timeline.length - 1;
  while (index > 0 && timeline[index].time > time) index--;

  const { state, time: startTime, duration } = timeline[index];
  // Events of one moment are one change
  let previousIndex = index;
  while (previousIndex > 0 && timeline[previousIndex].time === startTime) previousIndex--;
  const previous = timeline[previousIndex].state;
  const part = duration && previousIndex !== index ? clamp((time - startTime) / duration, 0, 1) : 1;
  const progress = ease(part);

  const radii = mixRadii(previous.radii, state.radii, progress);
  const isWindowKept = Boolean(previous.secondary && state.secondary);
  const isSwapping = part < 1 && isWindowKept && Boolean(previous.isSwapped) !== Boolean(state.isSwapped)
    && previous.hasWindow && state.hasWindow;
  const isShowing = part < 1 && Boolean(previous.hasWindow) !== Boolean(state.hasWindow);
  const layers = [false, true].flatMap((isSecondary): RoundVideoLayer[] => {
    const source = isSecondary ? state.secondary : state.primary;
    if (!source) return [];

    const to = getPlace(state, isSecondary);
    const from = isWindowKept || !isSecondary ? getPlace(previous, isSecondary) : to;
    const isWindow = !getIsMain(state, isSecondary);
    let place: Place = {
      x: lerp(from.x, to.x, progress),
      y: lerp(from.y, to.y, progress),
      size: lerp(from.size, to.size, progress),
    };
    if (isSwapping) {
      place = getSwapPlace(isWindow ? TO_WINDOW : TO_MIDDLE, part, isWindow ? to : from);
    } else if (isWindow && isShowing) {
      place = getShownPlace(state.window, state.hasWindow ? part : 1 - part);
    }
    if (place.size <= 0) return [];

    return [{
      source,
      place,
      isWindow,
      radii: mixRadii(CIRCLE, radii, clamp((place.size - WINDOW_SIZE) / (1 - WINDOW_SIZE), 0, 1)),
    }];
  });

  return layers.sort((a, b) => b.place.size - a.place.size);
}

function applyEvent(state: State, event: ApiRoundVideoEvent): State {
  switch (event.type) {
    case 'tracks':
      return {
        ...state,
        primary: buildSource(event.primary) || state.primary,
        secondary: event.secondary && buildSource(event.secondary),
      };
    case 'layout':
      return { ...state, isSwapped: event.isSwapped, hasWindow: event.hasWindow };
    case 'shape':
      return { ...state, radii: getShapeRadii(event.shape) };
    case 'windowCorner':
      return { ...state, window: getCorner(event.isLeft, event.isBottom) };
    case 'windowMove': {
      const main = state.isSwapped && state.secondary ? state.secondary : state.primary;
      if (!main) return state;
      return { ...state, window: { x: event.x / RECT_SCALE / main.size, y: event.y / RECT_SCALE / main.size } };
    }
  }
}

function buildSource({ x, y, width, height }: ApiRoundVideoRect): Source | undefined {
  const side = Math.min(width, height);
  if (side <= 0) return undefined;
  return {
    x: (x + (width - side) / 2) / RECT_SCALE,
    y: (y + (height - side) / 2) / RECT_SCALE,
    size: side / RECT_SCALE,
  };
}

function getIsMain(state: State, isSecondary: boolean) {
  return !state.secondary || isSecondary === Boolean(state.isSwapped);
}

function getPlace(state: State, isSecondary: boolean): Place {
  if (getIsMain(state, isSecondary)) return MAIN_PLACE;
  return { ...state.window, size: state.hasWindow ? WINDOW_SIZE : 0 };
}

function getCorner(isLeft?: boolean, isBottom?: boolean) {
  const shift = WINDOW_DISTANCE * Math.SQRT1_2;
  return { x: 0.5 + (isLeft ? -shift : shift), y: 0.5 + (isBottom ? shift : -shift) };
}

/** Turns the path, so that it starts or ends where the window is */
function getSwapPlace(path: typeof TO_WINDOW, part: number, window: Place): Place {
  const position = part * (path.length - 1);
  const index = Math.min(Math.floor(position), path.length - 2);
  const [x, y, size] = path[index].map((value, i) => lerp(value, path[index + 1][i], position - index));

  const cornerX = window.x - 0.5;
  const cornerY = window.y - 0.5;
  const distance = Math.hypot(cornerX, cornerY) / WINDOW_DISTANCE;
  const turn = Math.atan2(cornerY, cornerX) + Math.PI / 4;
  return {
    x: 0.5 + (x * Math.cos(turn) - y * Math.sin(turn)) * distance,
    y: 0.5 + (x * Math.sin(turn) + y * Math.cos(turn)) * distance,
    size,
  };
}

/** The window grows out of the edge of the shape */
function getShownPlace({ x, y }: State['window'], part: number): Place {
  const back = part - 1;
  const progress = 1 + (SHOW_OVERSHOOT + 1) * back ** 3 + SHOW_OVERSHOOT * back ** 2;
  const distance = lerp(HIDDEN_WINDOW_DISTANCE, WINDOW_DISTANCE, progress) / WINDOW_DISTANCE;
  return {
    x: 0.5 + (x - 0.5) * distance,
    y: 0.5 + (y - 0.5) * distance,
    size: Math.max(progress, 0) * WINDOW_SIZE,
  };
}

function ease(progress: number) {
  return progress * progress * (3 - 2 * progress);
}
