import { getGlobal, getPromiseActions } from '../global';

import { IS_MOBILE } from '../util/browser/windowEnvironment';
import { checkIfPushSupported } from '../util/notifications';
import { reconcilePushNotifications } from '../util/pushNotifications';

// A phone freezes a page that isn't on the screen, so messages can only come through the push service of its system.
// It is turned on once, by a tap: phones don't let a page ask on its own.

const STORAGE_KEY = 'mg-push-answer';

const listeners = new Set<NoneToVoidFunction>();
let isAnswered = readIsAnswered();

export function getIsPushOffered() {
  if (!IS_MOBILE || isAnswered || !checkIfPushSupported()) return false;
  const { currentUserId, isSynced, settings } = getGlobal();
  return Boolean(currentUserId && isSynced && !settings.byKey.hasPushNotifications);
}

export function subscribeToPushOffer(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function answerPushOffer() {
  isAnswered = true;
  try {
    localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // Storage is unavailable: the offer will come again with the next launch
  }
  listeners.forEach((listener) => listener());
}

/** Has to be called right from a tap. Returns whether Telegram knows this phone now */
export async function acceptPushOffer() {
  const settings = getPromiseActions().updateWebNotificationSettings({
    hasWebNotifications: true, hasPushNotifications: true,
  });
  answerPushOffer();
  await settings;
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  return reconcilePushNotifications();
}

function readIsAnswered() {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
}
