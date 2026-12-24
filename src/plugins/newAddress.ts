// Everyone who comes by the old address hears about the new one. Both give out the same app, but a browser keeps
// accounts and settings of each address apart, so moving is up to the user.

export const NEW_ADDRESS = 'mirokogram.miroko.fun';

const NEW_URL = `https://${NEW_ADDRESS}/`;
const OLD_HOST = 'denandr2010-design.github.io';
const STORAGE_KEY = 'mg-address-notice';
const LATER_DELAY = 3 * 24 * 60 * 60 * 1000;

const listeners = new Set<NoneToVoidFunction>();
let hiddenUntil = readHiddenUntil();

export function getIsNewAddressOffered() {
  return window.location.hostname === OLD_HOST && Date.now() > hiddenUntil;
}

export function subscribeToNewAddress(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Has to be called right from a tap */
export function openNewAddress() {
  if (!window.open(NEW_URL, '_blank')) window.location.href = NEW_URL;
}

export function postponeNewAddress() {
  hide(Date.now() + LATER_DELAY);
}

export function closeNewAddress() {
  hide(Number.MAX_SAFE_INTEGER);
}

function hide(until: number) {
  hiddenUntil = until;
  try {
    localStorage.setItem(STORAGE_KEY, String(until));
  } catch {
    // Storage is unavailable: the notice will come again with the next launch
  }
  listeners.forEach((listener) => listener());
}

function readHiddenUntil() {
  try {
    return Number(localStorage.getItem(STORAGE_KEY)) || 0;
  } catch {
    return 0;
  }
}
