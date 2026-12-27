import { askNative, callNative, IS_NATIVE_APP } from './bridge';

// What the phone lets the application do while its screen is closed

export type NativeStatus = {
  hasNotifications: boolean;
  /** The system doesn't put it to sleep to save the battery */
  isBatteryFree: boolean;
  isLinkOn: boolean;
  build: string;
};

const ANSWER_KEY = 'mg-background-answer';

const listeners = new Set<NoneToVoidFunction>();
let status: NativeStatus | undefined;
let isAnswered = IS_NATIVE_APP && Boolean(localStorage.getItem(ANSWER_KEY));

if (IS_NATIVE_APP) {
  void loadNativeStatus();
  // The user comes back from the settings of the phone
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void loadNativeStatus();
  });
}

export function getNativeStatus() {
  return status;
}

export function subscribeToBackground(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function loadNativeStatus() {
  setStatus(await askNative<NativeStatus>('status'));
}

export async function setIsLinkOn(isOn: boolean) {
  setStatus(await askNative<NativeStatus>('setLink', { isOn }));
}

export async function askForNotifications() {
  const isGranted = await askNative<boolean>('askNotifications');
  await loadNativeStatus();
  // After two refusals the system doesn't ask any more
  if (!isGranted) callNative('openNotificationSettings');
}

export function getIsBackgroundOffered() {
  return !isAnswered && Boolean(status?.hasNotifications && status.isLinkOn && !status.isBatteryFree);
}

export function acceptBackgroundOffer() {
  callNative('askBattery');
  answerBackgroundOffer();
}

export function answerBackgroundOffer() {
  isAnswered = true;
  localStorage.setItem(ANSWER_KEY, '1');
  listeners.forEach((listener) => listener());
}

function setStatus(newStatus: NativeStatus) {
  status = newStatus;
  listeners.forEach((listener) => listener());
}
