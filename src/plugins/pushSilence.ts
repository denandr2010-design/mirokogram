import { PUSH_IDB_STORE } from '../util/browser/idb';

declare const self: ServiceWorkerGlobalScope;

// The service worker's side of `pushGuard.ts`

export type SilentPushes = { count: number; lastAt: number };

export const SILENT_PUSHES_KEY = 'mg-silent-pushes';
const ANSWER_TIMEOUT = 700;

/** The page of the app that the user looks at now, whichever account it shows */
export async function findVisibleApp() {
  const scope = self.registration.scope;
  // A page that was reloaded past the worker isn't controlled by it
  const clients = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
    .filter(({ url }) => url.startsWith(scope));
  const answers = await Promise.all(clients.map(askIfVisible));
  return clients.find((_, index) => answers[index]);
}

export async function countSilentPush() {
  await PUSH_IDB_STORE.update<SilentPushes | undefined>(SILENT_PUSHES_KEY, (previous) => ({
    count: (previous?.count || 0) + 1, lastAt: Date.now(),
  }));
}

function askIfVisible(client: Client) {
  return new Promise<boolean>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const timer = setTimeout(() => finish(false), ANSWER_TIMEOUT);
    function finish(isVisible: boolean) {
      clearTimeout(timer);
      port1.close();
      resolve(isVisible);
    }
    port1.onmessage = ({ data }) => finish(data === true);
    try {
      client.postMessage({ type: 'askAppVisible' }, [port2]);
    } catch {
      finish(false);
    }
  });
}
