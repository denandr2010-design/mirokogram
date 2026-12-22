import { requestMutation } from '../lib/fasterdom/fasterdom';

// A row that scrolls sideways inside a page that scrolls down sometimes gets no swipes on iOS. When a finger has gone
// sideways and the row hasn't moved, the row is moved from here, with the same glide after the finger is lifted.

const DIRECTION_SLOP = 8;
const TAKEOVER_DISTANCE = 22;
const MIN_MOVES = 3;
const FRICTION = 0.94;
const MIN_SPEED = 0.03;
const FRAME = 16;

type Swipe = {
  row: HTMLElement;
  startX: number;
  startY: number;
  startLeft: number;
  isSideways?: boolean;
  moveCount: number;
  // Where the finger was when the row was taken over
  takenX?: number;
  lastX: number;
  lastTime: number;
  speed: number;
};

let swipe: Swipe | undefined;
let glideId = 0;

export function initSwipeScroll() {
  document.addEventListener('touchstart', handleStart, { passive: true, capture: true });
  document.addEventListener('touchmove', handleMove, { passive: true });
  document.addEventListener('touchend', handleEnd, { passive: true, capture: true });
  document.addEventListener('touchcancel', handleEnd, { passive: true, capture: true });
}

function handleStart(e: TouchEvent) {
  cancelAnimationFrame(glideId);
  swipe = undefined;
  if (e.touches.length > 1 || !(e.target instanceof Element)) return;
  if (e.target.closest('input, video, canvas:not(button canvas), [contenteditable]')) return;
  const row = findRow(e.target);
  if (!row) return;
  const { clientX, clientY } = e.touches[0];
  swipe = {
    row,
    startX: clientX,
    startY: clientY,
    startLeft: row.scrollLeft,
    moveCount: 0,
    lastX: clientX,
    lastTime: e.timeStamp,
    speed: 0,
  };
}

function handleMove(e: TouchEvent) {
  if (!swipe) return;
  // Something else drags with this finger
  if (e.defaultPrevented || e.touches.length > 1) {
    swipe = undefined;
    return;
  }
  const { clientX, clientY } = e.touches[0];
  const shiftX = clientX - swipe.startX;
  const shiftY = clientY - swipe.startY;
  if (swipe.isSideways === undefined) {
    if (Math.hypot(shiftX, shiftY) < DIRECTION_SLOP) return;
    swipe.isSideways = Math.abs(shiftX) > Math.abs(shiftY);
  }
  if (!swipe.isSideways) {
    swipe = undefined;
    return;
  }

  const { row, startLeft } = swipe;
  swipe.moveCount += 1;
  if (swipe.takenX === undefined) {
    if (row.scrollLeft !== startLeft) {
      swipe = undefined;
      return;
    }
    if (Math.abs(shiftX) < TAKEOVER_DISTANCE || swipe.moveCount < MIN_MOVES) return;
    swipe.takenX = clientX;
  }

  const time = Math.max(1, e.timeStamp - swipe.lastTime);
  swipe.speed = (swipe.lastX - clientX) / time;
  swipe.lastX = clientX;
  swipe.lastTime = e.timeStamp;
  const left = startLeft + swipe.takenX - clientX;
  requestMutation(() => {
    row.scrollLeft = left;
  });
}

function handleEnd() {
  if (!swipe || swipe.takenX === undefined) {
    swipe = undefined;
    return;
  }
  const { row } = swipe;
  let { speed } = swipe;
  let left = row.scrollLeft;
  swipe = undefined;

  function glide() {
    if (Math.abs(speed) < MIN_SPEED) return;
    left += speed * FRAME;
    speed *= FRICTION;
    row.scrollLeft = left;
    glideId = requestAnimationFrame(glide);
  }

  glideId = requestAnimationFrame(glide);
}

function findRow(target: Element) {
  let element: Element | null = target;
  while (element && element !== document.body) {
    if (element.scrollWidth > element.clientWidth + 1 && element instanceof HTMLElement
      && /auto|scroll/.test(getComputedStyle(element).overflowX)) return element;
    element = element.parentElement;
  }
  return undefined;
}
