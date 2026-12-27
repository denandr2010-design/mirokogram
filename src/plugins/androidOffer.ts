import { IS_ANDROID } from '../util/browser/windowEnvironment';
import { IS_NATIVE_APP } from './nativeApp/bridge';

// The same file tells the installed applications about new versions, see `Updates.java`

type AndroidAppInfo = { versionCode: number; versionName: string; urls: string[] };

const INFO_URL = 'android.json';
const CLOSE_KEY = 'mg-android-app-closed';

export const CAN_GET_ANDROID_APP = IS_ANDROID && !IS_NATIVE_APP;

const listeners = new Set<NoneToVoidFunction>();
let isClosed = readIsClosed();

export function getIsAndroidAppOffered() {
  return CAN_GET_ANDROID_APP && !isClosed;
}

export function subscribeToAndroidOffer(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function downloadAndroidApp() {
  try {
    const { urls }: AndroidAppInfo = await (await fetch(INFO_URL, { cache: 'no-store' })).json();
    if (!urls.length) return false;
    closeAndroidOffer();
    window.location.href = urls[0];
    return true;
  } catch {
    return false;
  }
}

export function closeAndroidOffer() {
  isClosed = true;
  try {
    localStorage.setItem(CLOSE_KEY, '1');
  } catch {
    // Storage is unavailable: the offer will come again with the next launch
  }
  listeners.forEach((listener) => listener());
}

function readIsClosed() {
  try {
    return Boolean(localStorage.getItem(CLOSE_KEY));
  } catch {
    return false;
  }
}
