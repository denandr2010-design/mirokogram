import type { PerformanceType, PerformanceTypeKey } from '../types';

import { IS_MOBILE } from '../util/browser/windowEnvironment';
import { getNativeInfo, IS_NATIVE_APP, subscribeToNative } from './nativeApp/bridge';
import { getIsScrolling } from './calmScroll';

// A phone in its battery saving mode has a slower processor and draws half of the frames, so blurs and endless
// animations make everything late. No browser tells about that mode, but its steady 30 frames per second give it away.

export type PowerSavingMode = '' | 'always' | 'never';

const STORAGE_KEY = 'mg-power-saving';
const STORAGE_TTL = 6 * 60 * 60 * 1000;
const EXPENSIVE_KEYS = new Set<PerformanceTypeKey>([
  'glassEffect', 'contextMenuBlur', 'autoplayGifs', 'autoplayVideos', 'loopAnimatedStickers', 'animatedEmoji',
  'storyRibbonAnimations',
]);
const FRAMES = 45;
const FULL_SPEED_GAP = 25;
const HALF_SPEED_GAPS = [28, 40];
const STEADY_PART = 0.7;
const FIRST_CHECK_DELAY = 5000;
const RETURN_CHECK_DELAY = 1500;
const CONFIRM_DELAY = 800;
const CHECK_INTERVAL = 60 * 1000;
// Phones sold with 3 GB report a bit less
const WEAK_PHONE_MEMORY = 3072;
const RELAPSE_TIME = 5 * 60 * 1000;

const listeners = new Set<NoneToVoidFunction>();
let mode: PowerSavingMode = '';
let isSlowPhone = IS_MOBILE && readLastState();
let checkTimer: number | undefined;
let isMeasuring = false;
let recoveredAt: number | undefined;
let isStuck = false;
// Waits until nobody looks: the whole screen is drawn anew, which looks like a reload
let measuredState: boolean | undefined;

export function getIsPowerSaving() {
  return mode === 'always' || (mode === '' && isSlowPhone);
}

export function getIsAllowedToSpend(key: PerformanceTypeKey) {
  return !getIsPowerSaving() || !EXPENSIVE_KEYS.has(key);
}

export function getAffordablePerformance(performanceType: PerformanceType): PerformanceType {
  if (!getIsPowerSaving()) return performanceType;
  const result = { ...performanceType };
  EXPENSIVE_KEYS.forEach((key) => {
    result[key] = false;
  });
  return result;
}

export function subscribeToPowerSaving(listener: NoneToVoidFunction) {
  listeners.add(listener);
}

export function setPowerSavingMode(newMode: PowerSavingMode) {
  if (newMode === mode) return;
  const wasSaving = getIsPowerSaving();
  mode = newMode;
  if (getIsPowerSaving() !== wasSaving) listeners.forEach((listener) => listener());
  if (!mode) scheduleCheck(0);
}

export function initPowerSaving() {
  if (!IS_MOBILE) return;
  if (IS_NATIVE_APP) {
    // The application knows for sure
    setIsSlowPhone(getNativeInfo().isPowerSaving || getIsWeakPhone());
    subscribeToNative('power', ({ isPowerSaving }) => setIsSlowPhone(isPowerSaving || getIsWeakPhone()));
    return;
  }
  scheduleCheck(FIRST_CHECK_DELAY);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      window.clearTimeout(checkTimer);
      if (measuredState !== undefined && !mode) setIsSlowPhone(measuredState);
      measuredState = undefined;
    } else {
      scheduleCheck(RETURN_CHECK_DELAY);
    }
  });
}

function scheduleCheck(delay: number) {
  if (!IS_MOBILE || IS_NATIVE_APP) return;
  window.clearTimeout(checkTimer);
  checkTimer = window.setTimeout(() => void check(), delay);
}

async function check() {
  if (mode || isStuck || document.hidden || isMeasuring) return;
  isMeasuring = true;
  const isSlow = await measure();
  isMeasuring = false;

  if (isSlow === undefined || isSlow === isSlowPhone) {
    if (isSlow !== undefined) measuredState = undefined;
    scheduleCheck(CHECK_INTERVAL);
    return;
  }

  // One measurement may meet something heavy on the screen
  await new Promise((resolve) => {
    setTimeout(resolve, CONFIRM_DELAY);
  });
  isMeasuring = true;
  const isSlowAgain = await measure();
  isMeasuring = false;
  if (isSlowAgain === isSlow) measuredState = isSlow;
  scheduleCheck(CHECK_INTERVAL);
}

/** `undefined` when the frames say nothing for sure */
function measure() {
  return new Promise<boolean | undefined>((resolve) => {
    const gaps: number[] = [];
    let previousAt: number | undefined;
    const countFrame = (now: number) => {
      if (document.hidden || getIsScrolling()) {
        resolve(undefined);
        return;
      }
      if (previousAt !== undefined) gaps.push(now - previousAt);
      previousAt = now;
      if (gaps.length < FRAMES) {
        requestAnimationFrame(countFrame);
        return;
      }

      const median = gaps.sort((a, b) => a - b)[Math.floor(FRAMES / 2)];
      const [min, max] = HALF_SPEED_GAPS;
      const steadyCount = gaps.filter((gap) => gap >= min && gap <= max).length;
      resolve(median < FULL_SPEED_GAP ? false : steadyCount >= FRAMES * STEADY_PART ? true : undefined);
    };
    requestAnimationFrame(countFrame);
  });
}

function getIsWeakPhone() {
  const { isLowMemory, memory } = getNativeInfo();
  return isLowMemory || memory < WEAK_PHONE_MEMORY;
}

function setIsSlowPhone(isSlow: boolean) {
  if (isSlow === isSlowPhone) return;
  // The phone copes only while the expensive things are off: turning them back on would make them blink all day
  if (isSlow && recoveredAt && Date.now() - recoveredAt < RELAPSE_TIME) isStuck = true;
  if (!isSlow) recoveredAt = Date.now();
  isSlowPhone = isSlow;
  try {
    if (isSlow) {
      localStorage.setItem(STORAGE_KEY, String(Date.now()));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage is unavailable: the next launch will measure from scratch
  }
  listeners.forEach((listener) => listener());
}

// The start is when a slow phone needs help the most
function readLastState() {
  try {
    return Date.now() - Number(localStorage.getItem(STORAGE_KEY) || 0) < STORAGE_TTL;
  } catch {
    return false;
  }
}
