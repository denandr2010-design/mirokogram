// The app stays open on a phone for weeks, and a new version comes only with a reload

const BUILD_URL = 'build.txt';
const BUILD_ID_REGEX = /^\w{6,40}$/;
const FIRST_CHECK_DELAY = 20 * 1000;
const CHECK_INTERVAL = 15 * 60 * 1000;
const RETURN_CHECK_PAUSE = 60 * 1000;

const listeners = new Set<NoneToVoidFunction>();
let newBuildId: string | undefined;
let skippedBuildId: string | undefined;
let checkedAt = 0;
let isInited = false;

export function initAppUpdate() {
  if (isInited || BUILD_ID === 'dev') return;
  isInited = true;
  window.setTimeout(() => void check(), FIRST_CHECK_DELAY);
  window.setInterval(() => void check(), CHECK_INTERVAL);
  document.addEventListener('visibilitychange', () => {
    if (Date.now() - checkedAt > RETURN_CHECK_PAUSE) void check();
  });
}

export function subscribeToAppUpdate(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getIsAppUpdateReady() {
  return Boolean(newBuildId) && newBuildId !== skippedBuildId;
}

export function skipAppUpdate() {
  skippedBuildId = newBuildId;
  listeners.forEach((listener) => listener());
}

export function installAppUpdate() {
  window.location.reload();
}

async function check() {
  if (document.hidden || !navigator.onLine) return;
  checkedAt = Date.now();
  try {
    const buildId = await load(`${BUILD_URL}?${checkedAt}`, 'no-store');
    if (!BUILD_ID_REGEX.test(buildId) || buildId === BUILD_ID || buildId === newBuildId) return;
    // The page itself may still come from a cache of the server: a reload would bring the same version again
    const page = await load(window.location.pathname, 'reload');
    if (!page.includes(buildId)) return;
    newBuildId = buildId;
    listeners.forEach((listener) => listener());
  } catch {
    // There is no connection, the next check will come
  }
}

async function load(url: string, cache: RequestCache) {
  const response = await fetch(url, { cache });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.text()).trim();
}
