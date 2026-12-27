// The other side is `Bridge.java` in the Android application. Everything else runs in browsers, where it is absent

export type NativeInsets = {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
  /** Height of the keyboard that lies over the page */
  overlay?: number;
  hasKeyboard?: boolean;
  /** Three buttons take more room at the bottom than the line for gestures */
  hasButtons?: boolean;
};

export type NativeInfo = {
  version: string;
  versionCode: number;
  sdk: number;
  android: string;
  model: string;
  /** In megabytes */
  memory: number;
  isLowMemory: boolean;
  isPowerSaving: boolean;
  isForeground: boolean;
  isLinkOn: boolean;
  /** An older view takes only text, so files go as text too */
  canSendBuffers: boolean;
  insets: NativeInsets;
  /** Taken by the system from the wallpaper of the phone, since Android 12 */
  accent?: string;
  isStarted?: boolean;
};

type NativeEvent = Record<string, any>;
type Listener = (event: any) => void;

declare global {
  interface Window {
    mgApp?: NativeInfo;
    mgBridge?: {
      postMessage(message: string | ArrayBuffer): void;
      onmessage?: (e: MessageEvent<string>) => void;
    };
  }
}

export const IS_NATIVE_APP = Boolean(window.mgBridge && window.mgApp);

const listeners = new Map<string, Set<Listener>>();
const requests = new Map<number, (value: any) => void>();
// The other side answers only after `hello`, which is sent when everybody here is ready to listen
let early: string[] | undefined = [];
let lastRequestId = 0;

export function getNativeInfo() {
  return window.mgApp!;
}

export function connectToNative() {
  window.mgBridge!.onmessage = (e) => {
    const event = JSON.parse(e.data) as NativeEvent;
    if (event.t === 'result') {
      requests.get(event.id)?.(event.value);
      requests.delete(event.id);
      return;
    }
    listeners.get(event.t)?.forEach((listener) => listener(event));
  };
  window.mgBridge!.postMessage(JSON.stringify({ t: 'hello' }));
  early!.forEach((message) => window.mgBridge!.postMessage(message));
  early = undefined;
}

export function callNative(type: string, payload?: Record<string, unknown>) {
  const message = JSON.stringify({ ...payload, t: type });
  if (early) early.push(message);
  else window.mgBridge!.postMessage(message);
}

export function askNative<T>(type: string, payload?: Record<string, unknown>) {
  lastRequestId += 1;
  const id = lastRequestId;
  return new Promise<T>((resolve) => {
    requests.set(id, resolve);
    callNative(type, { ...payload, id });
  });
}

export function subscribeToNative(type: string, listener: Listener) {
  const typeListeners = listeners.get(type) || new Set();
  typeListeners.add(listener);
  listeners.set(type, typeListeners);
  return () => {
    typeListeners.delete(listener);
  };
}
