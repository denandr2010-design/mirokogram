// Numbers for finding out what slows the app down on a phone where it can't be debugged. Nothing about chats is in them.

export type ScrollRecord = { frames: number; duration: number; longestGap: number };

const TICK = 2000;
const MAX_RECORDS = 20;
const MAX_STALLS = 20;
const STALL_MIN = 250;

const scrolls: ScrollRecord[] = [];
const stalls: number[] = [];

let current: ScrollRecord | undefined;
let lateLoads = 0;

export function initSpeedReport() {
  let lastTickAt = performance.now();
  window.setInterval(() => {
    const now = performance.now();
    const delay = Math.round(now - lastTickAt - TICK);
    lastTickAt = now;
    // Timers of a hidden page are slowed down on purpose
    if (delay < STALL_MIN || document.hidden) return;
    stalls.push(delay);
    if (stalls.length > MAX_STALLS) stalls.shift();
  }, TICK);
  document.addEventListener('visibilitychange', () => {
    lastTickAt = performance.now();
  });
}

export function noteScroll(isScrolling: boolean) {
  if (!isScrolling) {
    if (current?.frames) scrolls.push(current);
    if (scrolls.length > MAX_RECORDS) scrolls.shift();
    current = undefined;
    return;
  }

  const record: ScrollRecord = { frames: 0, duration: 0, longestGap: 0 };
  current = record;
  const startedAt = performance.now();
  let lastFrameAt = startedAt;
  const countFrame = () => {
    if (current !== record) return;
    const now = performance.now();
    record.frames++;
    record.duration = now - startedAt;
    record.longestGap = Math.max(record.longestGap, now - lastFrameAt);
    lastFrameAt = now;
    requestAnimationFrame(countFrame);
  };
  requestAnimationFrame(countFrame);
}

export function noteLateLoad() {
  lateLoads++;
}

export function getSpeedStats() {
  return { scrolls, stalls, lateLoads };
}
