import { PUSH_RELAY_URL } from '../config';
import { PUSH_IDB_STORE } from '../util/browser/idb';
import { bufferToBase64Url } from '../util/encoding/base64';

// The other side of it is in `deploy/push-relay/worker.js`

export const TEST_PUSH_DELAY = 10;
const LAST_PUSH_KEY = 'mg-last-push';

export function buildRelayEndpoint(endpoint: string) {
  return `${PUSH_RELAY_URL}/w/${bufferToBase64Url(new TextEncoder().encode(endpoint))}`;
}

/** An empty message, which the service worker takes for a test. Comes after `TEST_PUSH_DELAY` seconds */
export async function sendTestPush() {
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription || !PUSH_RELAY_URL) return false;
  const response = await fetch(`${buildRelayEndpoint(subscription.endpoint)}?delay=${TEST_PUSH_DELAY}`, {
    method: 'POST',
  });
  return response.ok;
}

/** Only the time is kept: it tells whether Telegram reaches this phone */
export function noteTelegramPush() {
  return PUSH_IDB_STORE.set(LAST_PUSH_KEY, Date.now());
}

export function loadLastPushTime() {
  return PUSH_IDB_STORE.get<number>(LAST_PUSH_KEY);
}
