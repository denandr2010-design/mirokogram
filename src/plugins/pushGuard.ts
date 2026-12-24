import { PUSH_IDB_STORE } from '../util/browser/idb';
import { IS_IOS, IS_TOUCH_ENV } from '../util/browser/windowEnvironment';
import { getAccountSlotUrl } from '../util/multiaccount';
import { reconcilePushNotifications } from '../util/pushNotifications';
import { getIsFeatureOn } from './features';
import { showInAppBanner } from './inAppBanners';
import { SILENT_PUSHES_KEY, type SilentPushes } from './pushSilence';

// Keeps notifications of the system away while the app is on the screen. The service worker asks the page about it, as a
// page that iOS has put to sleep can't answer. Safari takes a subscription away after the third message without a
// notification, so it is renewed before that, and once more if it is gone.

const MAX_SILENT_PUSHES = 2;
// Safari waits this long for a notification before it counts a message as a silent one
const COUNT_DELAY = 32 * 1000;
const RENEW_INTERVAL = 5 * 60 * 1000;

let checkTimer: number | undefined;
let renewedAt = 0;

export function initPushGuard() {
  if (!IS_TOUCH_ENV || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', handleMessage);
  navigator.serviceWorker.startMessages();
  if (!IS_IOS) return;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) scheduleCheck(0);
  });
  scheduleCheck(COUNT_DELAY);
}

function handleMessage({ data, ports }: MessageEvent) {
  if (data?.type === 'askAppVisible') {
    ports[0]?.postMessage(!document.hidden);
  } else if (data?.type === 'pushSilenced') {
    if (IS_IOS) scheduleCheck(COUNT_DELAY);
    const { slot, title, body } = data.payload || {};
    if (!slot || !getIsFeatureOn('inAppBanners')) return;
    showInAppBanner({
      key: String(Date.now()), title, body, accountSlot: slot,
    });
  }
}

export function openAccount(slot: number) {
  window.location.href = getAccountSlotUrl(slot);
}

function scheduleCheck(delay: number) {
  window.clearTimeout(checkTimer);
  checkTimer = window.setTimeout(() => void check().catch(() => undefined), delay);
}

async function check() {
  if (document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.pushManager) return;

  const subscription = await registration.pushManager.getSubscription();
  const silent = await PUSH_IDB_STORE.get<SilentPushes>(SILENT_PUSHES_KEY);
  if (subscription) {
    if (!silent || silent.count < MAX_SILENT_PUSHES || Date.now() - renewedAt < RENEW_INTERVAL) return;
    const rest = COUNT_DELAY - (Date.now() - silent.lastAt);
    if (rest > 0) {
      scheduleCheck(rest);
      return;
    }
    renewedAt = Date.now();
    await subscription.unsubscribe();
  } else if (!silent?.count) {
    return;
  }

  await PUSH_IDB_STORE.del(SILENT_PUSHES_KEY);
  await reconcilePushNotifications();
}
