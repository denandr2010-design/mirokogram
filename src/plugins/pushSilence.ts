import { getAccountSlot } from '../util/accountSlot';
import { PUSH_IDB_STORE } from '../util/browser/idb';

declare const self: ServiceWorkerGlobalScope;

// The service worker's side of `pushGuard.ts`

type PushBanner = { slot: number; title: string; body?: string };

export type VisibleApp = {
  slot: number;
  /** An iPhone hands messages to a copy of the worker that can't reach the page */
  client?: Client;
};
export type AppMark = { at: number; slot: number };
/** Exists only where the browser counts messages without a notification */
export type SilentPushes = { count: number; lastAt: number; banner?: PushBanner & { at: number } };

export const APP_MARK_KEY = 'mg-app-visible';
export const SILENT_PUSHES_KEY = 'mg-silent-pushes';
// Safari takes a subscription away after the third message without a notification
export const MAX_SILENT_PUSHES = 2;
const MARK_LIFETIME = 15 * 1000;
const ANSWER_TIMEOUT = 700;

/** The app that the user looks at now, whichever account it shows */
export async function findVisibleApp(): Promise<VisibleApp | undefined> {
  const scope = self.registration.scope;
  // A page that was reloaded past the worker isn't controlled by it
  const clients = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
    .filter(({ url }) => url.startsWith(scope));
  const answers = await Promise.all(clients.map(askIfVisible));
  const client = clients.find((_, index) => answers[index]);
  if (client) return { slot: getAccountSlot(client.url) || 1, client };

  const mark = await PUSH_IDB_STORE.get<AppMark>(APP_MARK_KEY);
  return mark && Date.now() - mark.at < MARK_LIFETIME ? { slot: mark.slot } : undefined;
}

/** Leaves a message to the open app. Returns `false` when a notification is needed to keep the subscription */
export async function silencePush({ slot, client }: VisibleApp, banner?: PushBanner) {
  const silent = await PUSH_IDB_STORE.get<SilentPushes>(SILENT_PUSHES_KEY);
  if (silent && silent.count >= MAX_SILENT_PUSHES) return false;

  const accountBanner = banner?.slot === slot ? undefined : banner;
  if (client) {
    client.postMessage({ type: 'pushSilenced', payload: accountBanner });
  } else if (silent && accountBanner) {
    await PUSH_IDB_STORE.set(SILENT_PUSHES_KEY, {
      ...silent, banner: { ...accountBanner, at: Date.now() },
    } satisfies SilentPushes);
  }
  return true;
}

export async function countSilentPush() {
  await PUSH_IDB_STORE.update<SilentPushes | undefined>(SILENT_PUSHES_KEY, (silent) => (
    silent && { ...silent, count: silent.count + 1, lastAt: Date.now() }
  ));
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
