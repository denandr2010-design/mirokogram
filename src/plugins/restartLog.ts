// Remembers when the app started over by itself. A phone closes a page that takes too much memory without telling it, so
// such a page leaves no goodbye behind.

export type Restart = { at: number; isByPhone: boolean };

const LOG_KEY = 'mg-restarts';
const ALIVE_KEY = 'mg-alive';
const GOODBYE_KEY = 'mg-goodbye';
const BEAT_INTERVAL = 10 * 1000;
const ALIVE_LIFETIME = 40 * 1000;
const GOODBYE_LIFETIME = 15 * 1000;
const LOG_PERIOD = 24 * 60 * 60 * 1000;
const MAX_LOG_LENGTH = 20;

let isExpected = false;
let isLeaving = false;

export function initRestartLog() {
  try {
    const now = Date.now();
    const isByPhone = now - Number(localStorage.getItem(ALIVE_KEY)) < ALIVE_LIFETIME;
    const isByPage = now - Number(localStorage.getItem(GOODBYE_KEY)) < GOODBYE_LIFETIME;
    if (isByPhone || isByPage) {
      const log = [...getRestarts(), { at: now, isByPhone }].slice(-MAX_LOG_LENGTH);
      localStorage.setItem(LOG_KEY, JSON.stringify(log));
    }
    localStorage.removeItem(GOODBYE_KEY);
    markAlive();
  } catch {
    return;
  }

  window.setInterval(markAlive, BEAT_INTERVAL);
  document.addEventListener('visibilitychange', markAlive);
  window.addEventListener('pageshow', () => {
    isLeaving = false;
  });
  window.addEventListener('pagehide', () => {
    isLeaving = true;
    localStorage.removeItem(ALIVE_KEY);
    if (!document.hidden && !isExpected) localStorage.setItem(GOODBYE_KEY, String(Date.now()));
  });
}

/** The user asked for the restart that follows */
export function expectRestart() {
  isExpected = true;
}

export function getRestarts(): Restart[] {
  try {
    const log = JSON.parse(localStorage.getItem(LOG_KEY) || '[]') as Restart[];
    return log.filter(({ at }) => Date.now() - at < LOG_PERIOD);
  } catch {
    return [];
  }
}

function markAlive() {
  if (isLeaving) return;
  if (document.hidden) localStorage.removeItem(ALIVE_KEY);
  else localStorage.setItem(ALIVE_KEY, String(Date.now()));
}
