import type { ApiRoundVideoEvent, ApiRoundVideoRect } from '../../api/types';

import { clamp, lerp } from '../math';
import { getShapeRadii, mixRadii, type ShapeRadii } from './shapes';

const TRANSITION_DURATION = 0.3;
const SWAP_DURATION = 0.46;
const RECT_SCALE = 10;
const WINDOW_SIZE = 0.36;
const WINDOW_DISTANCE = 0.44;
const MAIN_PLACE: Place = { x: 0.5, y: 0.5, size: 1 };
const CIRCLE = getShapeRadii('circle');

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
      duration: event.isInstant ? 0 : (isSwap ? SWAP_DURATION : TRANSITION_DURATION),
      state,
    });
  });

  return steps;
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
  const progress = duration && previousIndex !== index ? ease(clamp((time - startTime) / duration, 0, 1)) : 1;

  const radii = mixRadii(previous.radii, state.radii, progress);
  const isWindowKept = Boolean(previous.secondary && state.secondary);
  const layers = [false, true].flatMap((isSecondary): RoundVideoLayer[] => {
    const source = isSecondary ? state.secondary : state.primary;
    if (!source) return [];

    const to = getPlace(state, isSecondary);
    const from = isWindowKept || !isSecondary ? getPlace(previous, isSecondary) : to;
    const size = lerp(from.size, to.size, progress);
    if (size <= 0) return [];

    return [{
      source,
      place: { x: lerp(from.x, to.x, progress), y: lerp(from.y, to.y, progress), size },
      radii: mixRadii(CIRCLE, radii, clamp((size - WINDOW_SIZE) / (1 - WINDOW_SIZE), 0, 1)),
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

function getPlace(state: State, isSecondary: boolean): Place {
  const isMain = !state.secondary || isSecondary === Boolean(state.isSwapped);
  if (isMain) return MAIN_PLACE;
  return { ...state.window, size: state.hasWindow ? WINDOW_SIZE : 0 };
}

function getCorner(isLeft?: boolean, isBottom?: boolean) {
  const shift = WINDOW_DISTANCE * Math.SQRT1_2;
  return { x: 0.5 + (isLeft ? -shift : shift), y: 0.5 + (isBottom ? shift : -shift) };
}

function ease(progress: number) {
  return progress * progress * (3 - 2 * progress);
}
