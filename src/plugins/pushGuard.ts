import { PUSH_IDB_STORE } from '../util/browser/idb';
import { IS_IOS, IS_TOUCH_ENV } from '../util/browser/windowEnvironment';
import { ACCOUNT_SLOT, getAccountSlotUrl } from '../util/multiaccount';
import { reconcilePushNotifications } from '../util/pushNotifications';
import { getIsFeatureOn } from './features';
import { showInAppBanner } from './inAppBanners';
import {
  APP_MARK_KEY, type AppMark, MAX_SILENT_PUSHES, SILENT_PUSHES_KEY, type SilentPushes,
} from './pushSilence';

// Keeps notifications of the system away while the app is on the screen. The service worker asks the page about it, as a
// page that the phone has put to sleep can't answer. On an iPhone messages come to another copy of the worker, which
// sees no pages at all (WebKit bug 268797), so there the page keeps a fresh mark in the storage that both share.
// Safari takes a subscription away after the third message without a notification, so it is renewed before that.

const BEAT_INTERVAL = 5000;
// Safari waits this long for a notification before it counts a message as a silent one
const COUNT_DELAY = 32 * 1000;
const RENEW_INTERVAL = 2 * 60 * 1000;
const NO_SILENT_PUSHES: SilentPushes = { count: 0, lastAt: 0 };

let renewedAt = 0;
let shownBannerAt = Date.now();

export function initPushGuard() {
  if (!IS_TOUCH_ENV || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', handleMessage);
  navigator.serviceWorker.startMessages();
  if (!IS_IOS) return;
  document.addEventListener('visibilitychange', beat);
  window.addEventListener('pagehide', removeMark);
  window.setInterval(beat, BEAT_INTERVAL);
  void PUSH_IDB_STORE.update<SilentPushes>(SILENT_PUSHES_KEY, (silent) => silent || NO_SILENT_PUSHES)
    .catch(() => undefined);
  beat();
}

export function openAccount(slot: number) {
  window.location.href = getAccountSlotUrl(slot);
}

function handleMessage({ data, ports }: MessageEvent) {
  if (data?.type === 'askAppVisible') {
    ports[0]?.postMessage(getIsSilencing());
  } else if (data?.type === 'pushSilenced') {
    showAccountBanner(data.payload);
  }
}

function getIsSilencing() {
  return !document.hidden && getIsFeatureOn('silentWhileOpen');
}

function showAccountBanner(banner: SilentPushes['banner']) {
  if (!banner || !getIsFeatureOn('inAppBanners') || getIsFeatureOn('bannersOneAccount')) return;
  const { slot, title, body = '' } = banner;
  showInAppBanner({
    key: String(Date.now()), title, body, accountSlot: slot,
  });
}

function removeMark() {
  void PUSH_IDB_STORE.del(APP_MARK_KEY).catch(() => undefined);
}

function beat() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (getIsSilencing()) {
    void PUSH_IDB_STORE.set(APP_MARK_KEY, { at: Date.now(), slot: ACCOUNT_SLOT || 1 } satisfies AppMark)
      .catch(() => undefined);
  } else {
    removeMark();
  }
  if (!document.hidden) void checkSilentPushes().catch(() => undefined);
}

async function checkSilentPushes() {
  const silent = await PUSH_IDB_STORE.get<SilentPushes>(SILENT_PUSHES_KEY);
  if (!silent) return;
  if (silent.banner && silent.banner.at > shownBannerAt) {
    shownBannerAt = silent.banner.at;
    showAccountBanner(silent.banner);
  }

  const now = Date.now();
  if (silent.count < MAX_SILENT_PUSHES || now - silent.lastAt < COUNT_DELAY || now - renewedAt < RENEW_INTERVAL) return;
  renewedAt = now;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  await subscription?.unsubscribe();
  if (await reconcilePushNotifications()) await PUSH_IDB_STORE.set(SILENT_PUSHES_KEY, NO_SILENT_PUSHES);
}
