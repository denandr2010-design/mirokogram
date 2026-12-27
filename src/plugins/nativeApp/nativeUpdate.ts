import { callNative, IS_NATIVE_APP, subscribeToNative } from './bridge';

// The page comes from the phone itself there, so the application looks for updates on its own and tells how it goes

export type NativeUpdate = {
  status: 'idle' | 'checking' | 'loading' | 'ready' | 'offered' | 'installing' | 'latest' | 'failed';
  kind?: 'web' | 'package';
  size: number;
  /** From 0 to 1 */
  progress: number;
  version?: string;
  notes?: string;
};

const BYTES_IN_MB = 1024 * 1024;

const listeners = new Set<NoneToVoidFunction>();
let update: NativeUpdate = { status: 'idle', size: 0, progress: 0 };
let isAsked = false;

if (IS_NATIVE_APP) {
  subscribeToNative('update', (event) => {
    update = event as unknown as NativeUpdate;
    if (update.status === 'failed' || update.status === 'latest') isAsked = false;
    listeners.forEach((listener) => listener());
  });
}

export function getNativeUpdate() {
  return update;
}

export function subscribeToNativeUpdate(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getIsNativeUpdateFound() {
  return Boolean(update.kind) && (
    ['ready', 'offered', 'installing'].includes(update.status) || (update.status === 'loading' && isAsked)
  );
}

export function getIsNativeUpdateBusy() {
  return update.status === 'loading' || update.status === 'installing';
}

export function checkNativeUpdate() {
  callNative('checkUpdate', { isManual: true });
  return new Promise<NativeUpdate>((resolve) => {
    const unsubscribe = subscribeToNativeUpdate(() => {
      if (update.status === 'checking' || update.status === 'loading') return;
      unsubscribe();
      resolve(update);
    });
  });
}

export function applyNativeUpdate() {
  isAsked = true;
  callNative('applyUpdate');
}

export function describeNativeUpdate() {
  const {
    kind, status, progress, version, size,
  } = update;
  if (status === 'loading') return `Скачиваю обновление: ${Math.round(progress * 100)}%`;
  if (status === 'installing') return 'Устанавливаю…';
  const name = kind === 'package' ? `Вышла Mirokogram ${version}` : 'Вышла новая версия';
  return status === 'offered' && size ? `${name}, ${(size / BYTES_IN_MB).toFixed(1)} МБ` : name;
}
