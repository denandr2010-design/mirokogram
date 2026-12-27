import { IS_NATIVE_APP } from './nativeApp/bridge';
import {
  applyNativeUpdate, checkNativeUpdate, getIsNativeUpdateFound, getNativeUpdate, subscribeToNativeUpdate,
} from './nativeApp/nativeUpdate';
import { expectRestart } from './restartLog';

// The app stays open on a phone for weeks, and a new version comes only with a reload

const BUILD_URL = 'build.txt';
const BUILD_ID_REGEX = /^\w{6,40}$/;
const FIRST_CHECK_DELAY = 20 * 1000;
const CHECK_INTERVAL = 15 * 60 * 1000;
const RETURN_CHECK_PAUSE = 60 * 1000;

// `late` is a version that the server doesn't give out yet
export type AppUpdateState = 'ready' | 'latest' | 'late' | 'failed';

const listeners = new Set<NoneToVoidFunction>();
let newBuildId: string | undefined;
let skippedBuildId: string | undefined;
let checkedAt = 0;
let isInited = false;

export function initAppUpdate() {
  if (isInited || BUILD_ID === 'dev') return;
  isInited = true;
  if (IS_NATIVE_APP) {
    subscribeToNativeUpdate(() => listeners.forEach((listener) => listener()));
    return;
  }
  window.setTimeout(checkSilently, FIRST_CHECK_DELAY);
  window.setInterval(checkSilently, CHECK_INTERVAL);
  document.addEventListener('visibilitychange', () => {
    if (Date.now() - checkedAt > RETURN_CHECK_PAUSE) checkSilently();
  });
}

export function subscribeToAppUpdate(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getIsAppUpdateReady() {
  if (IS_NATIVE_APP) return getIsNativeUpdateFound() && skippedBuildId !== getNativeUpdateId();
  return Boolean(newBuildId) && newBuildId !== skippedBuildId;
}

export function skipAppUpdate() {
  skippedBuildId = IS_NATIVE_APP ? getNativeUpdateId() : newBuildId;
  listeners.forEach((listener) => listener());
}

export function installAppUpdate() {
  if (IS_NATIVE_APP) {
    applyNativeUpdate();
    return;
  }
  expectRestart();
  window.location.reload();
}

function checkSilently() {
  if (!document.hidden && navigator.onLine) void checkAppUpdate();
}

export async function checkAppUpdate(): Promise<AppUpdateState> {
  if (IS_NATIVE_APP) {
    const { status } = await checkNativeUpdate();
    return status === 'latest' || status === 'failed' ? status : 'ready';
  }
  checkedAt = Date.now();
  try {
    const buildId = await load(`${BUILD_URL}?${checkedAt}`, 'no-store');
    if (!BUILD_ID_REGEX.test(buildId)) return 'failed';
    if (buildId === BUILD_ID) return 'latest';
    if (buildId === newBuildId) return 'ready';
    // The page itself may still come from a cache of the server: a reload would bring the same version again
    const page = await load(window.location.pathname, 'reload');
    if (!page.includes(buildId)) return 'late';
    newBuildId = buildId;
    listeners.forEach((listener) => listener());
    return 'ready';
  } catch {
    return 'failed';
  }
}

function getNativeUpdateId() {
  const { kind, version } = getNativeUpdate();
  return `${kind} ${version}`;
}

async function load(url: string, cache: RequestCache) {
  const response = await fetch(url, { cache });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.text()).trim();
}
