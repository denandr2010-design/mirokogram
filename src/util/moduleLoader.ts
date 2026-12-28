import { DEBUG } from '../config';
import { createCallbackManager } from './callbacks';
import { pause } from './schedulers';

export enum Bundles {
  Auth,
  Main,
  Extra,
  Calls,
  Stars,
  Editor,
  Wallet,
  Stories,
}

interface ImportedBundles {
  [Bundles.Auth]: typeof import('../bundles/auth');
  [Bundles.Main]: typeof import('../bundles/main');
  [Bundles.Extra]: typeof import('../bundles/extra');
  [Bundles.Calls]: typeof import('../bundles/calls');
  [Bundles.Stars]: typeof import('../bundles/stars');
  [Bundles.Editor]: typeof import('../bundles/editor');
  [Bundles.Wallet]: typeof import('../bundles/wallet');
  [Bundles.Stories]: typeof import('../bundles/stories');
}

type BundleLoaders = {
  [K in keyof ImportedBundles]: () => Promise<ImportedBundles[K]>
};

export type BundleModules<B extends keyof ImportedBundles> = keyof ImportedBundles[B];

const RETRY_DELAYS = [500, 2000, 6000, 15000];
const IMPORTED_PATH = /\bimport\(\s*["'`]([^"'`]+\.js)["'`]/;
const LOADERS: BundleLoaders = {
  [Bundles.Auth]: () => import('../bundles/auth'),
  [Bundles.Main]: () => import('../bundles/main'),
  [Bundles.Extra]: () => import('../bundles/extra'),
  [Bundles.Calls]: () => import('../bundles/calls'),
  [Bundles.Stars]: () => import('../bundles/stars'),
  [Bundles.Editor]: () => import('../bundles/editor'),
  [Bundles.Wallet]: () => import('../bundles/wallet'),
  [Bundles.Stories]: () => import('../bundles/stories'),
};
const LOAD_PROMISES = new Map<Bundles, Promise<unknown>>();
const MEMORY_CACHE: Partial<ImportedBundles> = {};

const { addCallback, runCallbacks } = createCallbackManager();

export async function loadBundle<B extends Bundles>(bundleName: B): Promise<ImportedBundles[B]> {
  let promise = LOAD_PROMISES.get(bundleName) as Promise<ImportedBundles[B]> | undefined;
  if (!promise) {
    if (DEBUG && bundleName === Bundles.Main) {
      // eslint-disable-next-line no-console
      console.log('>>> START LOAD MAIN BUNDLE');
    }

    promise = loadWithRetries<ImportedBundles[B]>(LOADERS[bundleName]);
    LOAD_PROMISES.set(bundleName, promise);
    promise.catch(() => {
      LOAD_PROMISES.delete(bundleName);
    });
  }

  const bundle = await promise;

  if (!MEMORY_CACHE[bundleName]) {
    MEMORY_CACHE[bundleName] = bundle;
    runCallbacks(bundle);
  }

  return bundle;
}

// Safari remembers a module that has failed to load and never asks for it again, unless its address is different
async function loadWithRetries<T>(load: () => Promise<T>) {
  const path = String(load).match(IMPORTED_PATH)?.[1];
  for (let i = 0; ; i++) {
    try {
      return await (i && path ? import(/* @vite-ignore */ `${path}?retry=${i}`) as Promise<T> : load());
    } catch (err) {
      if (i === RETRY_DELAYS.length) throw err;
      await pause(RETRY_DELAYS[i]);
    }
  }
}

export async function loadModule<B extends Bundles>(bundleName: B) {
  await loadBundle(bundleName);
}

export function getModuleFromMemory<B extends Bundles, M extends BundleModules<B>>(
  bundleName: B, moduleName: M,
): ImportedBundles[B][M] | undefined {
  const bundle = MEMORY_CACHE[bundleName] as ImportedBundles[B];

  if (!bundle) {
    return undefined;
  }

  return bundle[moduleName];
}

export const addLoadListener = addCallback;
