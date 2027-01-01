import { getActions, getGlobal, setGlobal } from '../global';

import type {
  ApiChat, ApiMessage, ApiMessageEntity, ApiUpdatePluginTl, ApiUser, PluginTlObject,
} from '../api/types';
import type { GlobalState } from '../global/types';
import { ApiMediaFormat, MAIN_THREAD_ID } from '../api/types';
import { SettingsScreens } from '../types';

import { EDITABLE_INPUT_CSS_SELECTOR, SERVICE_NOTIFICATIONS_USER_ID } from '../config';
import { isUserOnline } from '../global/helpers';
import {
  selectChat, selectChatLastMessage, selectChatLastMessageId, selectChatMessage, selectChatMessages,
  selectCurrentMessageList, selectUser, selectUserStatus,
} from '../global/selectors';
import { selectThreadReadState } from '../global/selectors/threads';
import { copyTextToClipboard } from '../util/clipboard';
import download from '../util/download';
import { isCurrentTabMaster } from '../util/establishMultitabRole';
import { refreshTranslations } from '../util/localization';
import parseHtmlAsFormattedText from '../util/text/parseHtmlAsFormattedText';
import { callApi } from '../api/gramjs';
import buildAttachment from '../components/middle/composer/helpers/buildAttachment';
import { type AndroidTheme, getAndroidTheme } from './androidTheme';
import { getIsScrolling } from './calmScroll';
import { clearKeptMessages, getKeptMessages } from './deletedMessages';
import { getIsFeatureOn, setFeature } from './features';
import { handleNativeCore, stopNativeCores } from './nativeCores';
import {
  getIsCodeSaved, type PluginFiles, readCodes, readPluginFiles, removeCode, saveCodes, savePluginFiles,
} from './pluginCodes';
import { getPluginFeatures, removePluginFeatures, setPluginFeatures } from './pluginFeatures';
import { initPluginLooks, removePluginLook, setPluginLook } from './pluginLooks';
import { removePluginRules, setPluginRules } from './pluginRules';
import { removePluginTexts, setPluginTexts } from './pluginTexts';
import { removePluginPresence, setPluginPresence } from './presence';

// A loose signature keeps these few calls from instantiating the typed API map
const invokeApi = callApi as unknown as (name: string, args: AnyLiteral) => Promise<any>;

export type PluginLang = 'js' | 'python';

export type PluginCommand = {
  name: string;
  description: string;
};

export type PluginInfo = {
  id: string;
  lang?: PluginLang;
  name: string;
  version?: string;
  author?: string;
  description?: string;
  /** Short name of a sticker set and an index in it */
  icon?: string;
  sourceUrl?: string;
  code: string;
  isEnabled: boolean;
  storage: Record<string, unknown>;
};

export type PluginRuntimeState = {
  isLoaded: boolean;
  commands: PluginCommand[];
  hasSendHooks: boolean;
  hasSettings?: boolean;
  hooks?: string[];
  error?: string;
  logs: string[];
};

export type PluginOutgoingMessage = {
  chatId: string;
  text: string;
  replyToId?: number;
};

export type PluginMenuItem = {
  pluginId: string;
  itemId: string;
  type: string;
  text: string;
  subtext?: string;
  isJs?: boolean;
  when?: 'edited' | 'incoming';
};

export type PluginSettingItem = {
  kind: 'header' | 'divider' | 'switch' | 'selector' | 'input' | 'edittext' | 'text';
  key?: string;
  text?: string;
  subtext?: string;
  value?: string | number | boolean;
  items?: string[];
  multiline?: boolean;
  accent?: boolean;
  red?: boolean;
  onChange?: number;
  onClick?: number;
  sub?: number;
};

type OutgoingResult = {
  text?: string;
  entities?: ApiMessageEntity[];
  cancel?: boolean;
  /** Goes above the text as a folded quote and takes the place of the reply */
  quote?: string;
};

export type PluginDialogField = {
  kind: 'text' | 'input' | 'check' | 'button';
  id: number;
  text?: string;
  value?: string | boolean;
  hint?: string;
  label?: string;
  sublabel?: string;
};

export type PluginDialog = {
  title?: string;
  message?: string;
  fields?: PluginDialogField[];
  items?: string[];
  selectedItem?: number;
  positive?: string;
  negative?: string;
  neutral?: string;
};

export type PluginDialogResult = {
  button?: number;
  item?: number;
  field?: number;
  values?: Record<number, string | boolean>;
};

export type PluginViewStyle = Record<string, unknown>;

/** An Android view as `_views.py` describes it: the keys are short, since trees are sent whole */
export type PluginView = {
  /** Id */
  i: number;
  /** Kind */
  t: string;
  s: PluginViewStyle;
  c?: PluginView[];
  /** Text and styles of its parts */
  x?: string;
  sp?: [start: number, end: number, look: PluginViewStyle][];
  /** Changes when the plugin itself has set the text of a field */
  r?: number;
  /** Value of a switch or a progress */
  v?: number;
  hint?: string;
  icon?: string;
  tint?: string;
  shape?: PluginViewStyle;
  val?: string;
  sub?: string;
  red?: number;
  click?: number;
  long?: number;
  off?: number;
  pass?: number;
  /** Latest scripts for a page, and how many there have been */
  js?: string[];
  n?: number;
};

export type PluginPage = {
  html?: string;
  url?: string;
  /** Objects of the plugin that the page may call */
  names: string[];
};

export type PluginWindow = {
  id: number;
  pluginId: string;
  kind: 'dialog' | 'sheet' | 'screen';
  title: string;
  message: string;
  buttons: Record<string, string>;
  isCancelable: boolean;
  /** Made for a phone lying on its side */
  isWide?: boolean;
  actions: { id: number; icon?: string }[];
  view?: PluginView;
  isClosed?: boolean;
};

export type PluginCommandHint = {
  pluginCommand: string;
  description: string;
  isPinned?: boolean;
  isAnswer?: boolean;
};

export type PluginHintStyle = {
  rowHeight: number;
  maxRows: number;
  commandSize: number;
  descriptionSize: number;
};

type CommandHintsResult = {
  isDisabled?: boolean;
  items?: { command: string; description: string; isPinned?: boolean }[];
  hidden?: string[];
  style?: PluginHintStyle;
};

const STORAGE_KEY = 'tt-plugins';
const DATA_KEY_PREFIX = 'tt-plugin-data:';
const DATA_SAVE_DELAY = 700;
const SANDBOX_START_DELAY = 1200;
const LOADING_TIMEOUT = 20000;
const SANDBOX_URL = './plugin-sandbox.html';
const PYSDK_PATH = './pysdk/';
const OUTGOING_TIMEOUT = 20000;
const SANDBOX_REQUEST_TIMEOUT = 20000;
const MAX_LOGS = 50;
const MAX_WINDOWS = 8;
const WINDOW_CLOSE_TIME = 300;
const MAX_HISTORY = 100;
const CHANNEL_ID_BASE = 10n ** 12n;
const STATE_SYNC_INTERVAL = 1000;
const COMMAND_ANSWER_TIME = 30000;
const OWNLESS_SEND_TTL = 5000;
const MAX_SYNCED_DIALOGS = 1000;
const MAX_DRAFT_LENGTH = 4096;
const HINTS_TTL = 10000;
const HINTS_TIMEOUT = 1500;
const BLOB_URL_TTL = 60000;

// The first argument of these is the id of a chat or a user
const PEER_METHODS = new Set([
  'sendMessage', 'editMessage', 'sendFile', 'openChat', 'getUser', 'getChat', 'getHistory', 'fetchHistory',
  'getDeleted', 'clearDeleted',
]);

let plugins: PluginInfo[] = readPlugins();
const runtime = new Map<string, PluginRuntimeState>();
const listeners = new Set<NoneToVoidFunction>();
const dirtyDataIds = new Set<string>();
const pendingOutgoing = new Map<number, (result: OutgoingResult) => void>();
const pendingRequests = new Map<number, (result: unknown) => void>();
let menuItems: PluginMenuItem[] = [];

let iframe: HTMLIFrameElement | undefined;
let isSandboxReady = false;
let requestSeq = 0;
let isStartRequested = false;
let dataSaveTimer: number | undefined;
let sentHooks = '';
let lastSyncedChats: GlobalState['chats'] | undefined;
let lastSyncedMessages: GlobalState['messages'] | undefined;
let stateSyncTimer: number | undefined;
let sentDialogs = new Map<string, string>();
let sentState: string | undefined;
let sentTheme: AndroidTheme | undefined;
let dialogQueue: { dialog: PluginDialog; resolve: (result: PluginDialogResult) => void }[] = [];
let pluginWindows: PluginWindow[] = [];
const pluginPages = new Map<number, PluginPage>();
let pluginFiles: PluginFiles | undefined;
let hintsCache: { promise: Promise<CommandHintsResult>; time: number } | undefined;
let hintStyle: PluginHintStyle | undefined;
let openedPluginId: string | undefined;
let lastOwnSend: { chatId: string; sentAt: number } | undefined;
const ownlessSends = new Map<string, number>();

function readPlugins(): PluginInfo[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const stored = raw ? JSON.parse(raw) as PluginInfo[] : [];
    return stored.map((plugin) => {
      const data = localStorage.getItem(`${DATA_KEY_PREFIX}${plugin.id}`);
      return { ...plugin, code: plugin.code || '', storage: data ? JSON.parse(data) : plugin.storage || {} };
    });
  } catch {
    return [];
  }
}

// Plugins save their settings often, and their code is large, so the two are stored apart
function schedulePluginDataSave(id: string) {
  dirtyDataIds.add(id);
  dataSaveTimer ||= window.setTimeout(flushPluginData, DATA_SAVE_DELAY);
}

function flushPluginData() {
  window.clearTimeout(dataSaveTimer);
  dataSaveTimer = undefined;
  dirtyDataIds.forEach((id) => {
    const plugin = plugins.find((current) => current.id === id);
    if (!plugin) return;
    try {
      localStorage.setItem(`${DATA_KEY_PREFIX}${id}`, JSON.stringify(plugin.storage));
    } catch {
      // Storage is full: settings stay until reload
    }
  });
  dirtyDataIds.clear();
}

function savePlugins() {
  plugins.forEach(({ id }) => dirtyDataIds.add(id));
  flushPluginData();
  const isListSaved = savePluginList();

  const newCodes = plugins.filter(({ id, code }) => code && !getIsCodeSaved(id, code));
  if (!newCodes.length) return;
  saveCodes(newCodes.map(({ id, code }) => [id, code])).then(savePluginList, () => isListSaved).then((isSaved) => {
    if (isSaved) return;
    getActions().showNotification({
      message: 'На устройстве не хватает места, поэтому после перезапуска плагин придётся поставить заново',
    });
  });
}

function savePluginList() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plugins.map((plugin) => ({
      ...plugin,
      code: !plugin.code || getIsCodeSaved(plugin.id, plugin.code) ? undefined : plugin.code,
      storage: undefined,
    }))));
    return true;
  } catch {
    return false;
  }
}

async function loadPluginCodes() {
  pluginFiles = await readPluginFiles();
  const missingIds = plugins.filter(({ code }) => !code).map(({ id }) => id);
  const codes = missingIds.length ? await readCodes(missingIds).catch(() => undefined) : undefined;
  plugins = plugins.map((plugin) => (plugin.code ? plugin : { ...plugin, code: codes?.get(plugin.id) || '' }));
  // Those from the times when everything was in `localStorage` move out of it
  if (plugins.some(({ id, code }) => code && !getIsCodeSaved(id, code))) savePlugins();
  notify();
}

function notify() {
  listeners.forEach((listener) => listener());
}

function postToSandbox(message: AnyLiteral) {
  iframe?.contentWindow?.postMessage(message, '*');
}

function requestSandbox<T>(message: AnyLiteral, fallback: T, isPatient?: boolean): Promise<T> {
  if (!isSandboxReady) return Promise.resolve(fallback);

  const reqId = ++requestSeq;
  postToSandbox({ ...message, reqId });
  return new Promise((resolve) => {
    pendingRequests.set(reqId, resolve as (result: unknown) => void);
    if (isPatient) return;
    setTimeout(() => {
      if (pendingRequests.delete(reqId)) resolve(fallback);
    }, SANDBOX_REQUEST_TIMEOUT);
  });
}

function getRuntime(id: string) {
  let state = runtime.get(id);
  if (!state) {
    state = {
      isLoaded: false, commands: [], hasSendHooks: false, logs: [],
    };
    runtime.set(id, state);
  }
  return state;
}

function addLog(id: string, text: string) {
  const state = getRuntime(id);
  state.logs = [...state.logs, text].slice(-MAX_LOGS);
  notify();
}

function loadInSandbox(plugin: PluginInfo) {
  if (!isSandboxReady) return;
  if (!plugin.code) {
    getRuntime(plugin.id).error = 'Код плагина не сохранился, установи его заново';
    notify();
    return;
  }
  postToSandbox({
    type: 'load',
    id: plugin.id,
    lang: plugin.lang || 'js',
    code: plugin.code,
    storage: plugin.storage,
    sdkBase: new URL(PYSDK_PATH, window.location.href).href,
    context: buildContext(),
  });
}

// Some plugins are libraries that others import by id, so they have to start first
function sortByDependencies(list: PluginInfo[]) {
  const getIsLibrary = ({ id }: PluginInfo) => {
    const importRegex = new RegExp(`^\\s*(?:from|import)\\s+${id}\\b`, 'm');
    return list.some((plugin) => plugin.id !== id && importRegex.test(plugin.code));
  };
  const libraries = list.filter(getIsLibrary);
  return [...libraries, ...list.filter((plugin) => !libraries.includes(plugin))];
}

function unloadInSandbox(id: string) {
  runtime.delete(id);
  stopNativeCores(id);
  removePluginRules(id);
  removePluginLook(id);
  removePluginFeatures(id);
  removePluginPresence(id);
  if (removePluginTexts(id)) refreshTranslations();
  menuItems = menuItems.filter((item) => item.pluginId !== id);
  if (isSandboxReady) postToSandbox({ type: 'unload', id });
}

export function initPluginHost() {
  initPluginLooks(askWithTimeout, (id) => setPluginEnabled(id, false));
  if (isStartRequested) return;
  isStartRequested = true;
  window.addEventListener('pagehide', flushPluginData);
  // The chat list comes first: Python takes seconds of processor time to start
  const codesPromise = loadPluginCodes();
  window.setTimeout(() => {
    void codesPromise.then(startSandbox);
  }, SANDBOX_START_DELAY);
}

function restartSandbox(hungPluginId?: string) {
  const plugin = plugins.find(({ id }) => id === hungPluginId);
  if (plugin) {
    plugins = plugins.map((current) => (current === plugin ? { ...plugin, isEnabled: false } : current));
    savePlugins();
  }
  isSandboxReady = false;
  runtime.clear();
  menuItems = [];
  iframe?.remove();
  window.removeEventListener('message', handleSandboxMessage);
  updateTlBridge();
  startSandbox();
  getActions().showNotification({
    message: plugin ? `Плагин «${plugin.name}» завис, поэтому выключен` : 'Плагины зависли и запускаются заново',
  });
  notify();
}

function startSandbox() {
  iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.tabIndex = -1;
  iframe.style.display = 'none';
  iframe.src = SANDBOX_URL;
  window.addEventListener('message', handleSandboxMessage);
  document.body.appendChild(iframe);
}

function getHasPythonPlugins() {
  return plugins.some((plugin) => plugin.isEnabled && plugin.lang === 'python');
}

// Python plugins work with raw Telegram objects, which are forwarded only while such plugins are enabled
function updateTlBridge() {
  hintsCache = undefined;
  const isNeeded = isSandboxReady && getHasPythonPlugins();
  if (isNeeded === Boolean(stateSyncTimer)) return;

  if (!isNeeded) {
    window.clearInterval(stateSyncTimer);
    stateSyncTimer = undefined;
    document.removeEventListener('visibilitychange', syncState);
    void invokeApi('setPluginUpdatesEnabled', { isEnabled: false });
    return;
  }

  sentDialogs = new Map();
  sentState = undefined;
  lastSyncedChats = undefined;
  sentHooks = '';
  stateSyncTimer = window.setInterval(syncState, STATE_SYNC_INTERVAL);
  document.addEventListener('visibilitychange', syncState);
  void invokeApi('setPluginUpdatesEnabled', { isEnabled: true }).then((entities) => {
    if (entities) postToSandbox({ type: 'tl', payload: entities });
  });
}

function buildDialogState(global: GlobalState, id: string, folder: number) {
  const readState = selectThreadReadState(global, id, MAIN_THREAD_ID);
  return {
    id,
    unread: readState?.unreadCount || 0,
    readInbox: readState?.lastReadInboxMessageId || 0,
    readOutbox: readState?.lastReadOutboxMessageId || 0,
    top: selectChatLastMessageId(global, id) || 0,
    date: selectChatLastMessage(global, id)?.date || 0,
    folder,
    pinned: Boolean(global.chats.orderedPinnedIds[folder ? 'archived' : 'active']?.includes(id)),
  };
}

function sendHookNames() {
  const names = Array.from(new Set(Array.from(runtime.values()).flatMap(({ hooks }) => hooks || [])));
  if (names.join() === sentHooks) return;
  sentHooks = names.join();
  void invokeApi('setPluginHooks', { names });
}

function syncState() {
  if (!stateSyncTimer || getIsScrolling()) return;
  const global = getGlobal();
  const { active, archived } = global.chats.listIds;
  const dialogs: ReturnType<typeof buildDialogState>[] = [];
  const hasChanges = global.chats !== lastSyncedChats || global.messages !== lastSyncedMessages;
  lastSyncedChats = global.chats;
  lastSyncedMessages = global.messages;

  (hasChanges ? [active, archived] : []).forEach((ids, folder) => {
    ids?.slice(0, MAX_SYNCED_DIALOGS).forEach((id) => {
      if (id === SERVICE_NOTIFICATIONS_USER_ID) return;
      const dialog = buildDialogState(global, id, folder);
      const signature = Object.values(dialog).join();
      if (sentDialogs.get(id) === signature) return;
      sentDialogs.set(id, signature);
      dialogs.push(dialog);
    });
  });

  const chatId = selectCurrentMessageList(global)?.chatId;
  const input = document.querySelector<HTMLElement>(EDITABLE_INPUT_CSS_SELECTOR);
  const state = {
    visible: !document.hidden && document.hasFocus(),
    chatId: chatId && chatId !== SERVICE_NOTIFICATIONS_USER_ID ? chatId : '',
    draft: (input?.textContent || '').trim().slice(0, MAX_DRAFT_LENGTH),
  };
  const stateSignature = JSON.stringify(state);
  const theme = getAndroidTheme();
  if (!dialogs.length && stateSignature === sentState && theme === sentTheme) return;
  sentState = stateSignature;
  postToSandbox({ type: 'state', state: { ...state, dialogs, ...(theme !== sentTheme && { theme }) } });
  sentTheme = theme;
}

// The app's own screens may use the bridge too
export async function invokeRawRequest(request: PluginTlObject): Promise<PluginTlObject> {
  const response = await invokeApi('invokePluginRequest', { request });
  if (!response || response.error) throw new Error(response?.error || 'Нет ответа');
  return response.result;
}

export function forwardTlUpdate({ json }: ApiUpdatePluginTl) {
  if (!stateSyncTimer || !isCurrentTabMaster()) return;
  postToSandbox({ type: 'tl', payload: json });
}

export function dispatchSentMessage(message: ApiMessage) {
  if (!stateSyncTimer || !isCurrentTabMaster() || message.chatId === SERVICE_NOTIFICATIONS_USER_ID) return;
  postToSandbox({
    type: 'sent',
    message: { ...buildPluginMessage(message), context: buildContext(message.chatId, message.senderId) },
  });
}

export function showPluginDialog(dialog: PluginDialog) {
  return new Promise<PluginDialogResult>((resolve) => {
    dialogQueue = [...dialogQueue, { dialog, resolve }];
    notify();
  });
}

export async function askInDialog(question: string, positive: string) {
  const { button } = await showPluginDialog({ message: question, positive, negative: 'Отмена' });
  return button === -1;
}

// The dialog that answers «no» by itself when nobody presses anything
async function askWithTimeout(question: string, seconds: number) {
  const dialog: PluginDialog = {
    title: 'Оставить это оформление?', message: question, positive: 'Оставить', negative: 'Вернуть',
  };
  let secondsLeft = seconds;
  const timer = window.setInterval(() => {
    if (getCurrentPluginDialog() !== dialog || document.hidden) return;
    secondsLeft -= 1;
    if (!secondsLeft) closePluginDialog({});
  }, 1000);
  const { button } = await showPluginDialog(dialog);
  window.clearInterval(timer);
  return button === -1;
}

export function getPluginPage(viewId: number) {
  return pluginPages.get(viewId);
}

export function getPluginWindows() {
  return pluginWindows;
}

export function sendPluginWindowEvent(windowId: number, event: string, viewId = 0, value?: unknown) {
  postToSandbox({ type: 'windowEvent', windowId, viewId, event, value });
}

export function closePluginWindow(id: number) {
  if (!pluginWindows.some((current) => current.id === id && !current.isClosed)) return;
  pluginWindows = pluginWindows.map((current) => (current.id === id ? { ...current, isClosed: true } : current));
  notify();
  // It has to be there for its closing animation
  window.setTimeout(() => {
    pluginWindows = pluginWindows.filter((current) => current.id !== id || !current.isClosed);
    if (!pluginWindows.length) pluginPages.clear();
    notify();
  }, WINDOW_CLOSE_TIME);
}

function showPluginWindow(shown: PluginWindow) {
  if (!plugins.some(({ id, isEnabled }) => id === shown.pluginId && isEnabled)) return;
  const isKnown = pluginWindows.some(({ id }) => id === shown.id);
  if (!isKnown && pluginWindows.length >= MAX_WINDOWS) throw new Error('Слишком много окон');
  pluginWindows = isKnown
    ? pluginWindows.map((current) => (current.id === shown.id && !current.isClosed ? shown : current))
    : [...pluginWindows, shown];
  notify();
}

export function getCurrentPluginDialog() {
  return dialogQueue[0]?.dialog;
}

export function closePluginDialog(result: PluginDialogResult) {
  const [current, ...rest] = dialogQueue;
  dialogQueue = rest;
  current?.resolve(result);
  notify();
}

export function getPluginHintStyle() {
  return hintStyle;
}

function requestCommandHints() {
  if (!hintsCache || Date.now() - hintsCache.time > HINTS_TTL) {
    hintsCache = {
      promise: getHasPythonPlugins()
        ? requestSandbox<CommandHintsResult>({ type: 'commandHints' }, {}) : Promise.resolve({}),
      time: Date.now(),
    };
  }
  return Promise.race([
    hintsCache.promise,
    new Promise<CommandHintsResult>((resolve) => {
      setTimeout(() => resolve({}), HINTS_TIMEOUT);
    }),
  ]);
}

export async function getPluginCommandHints(query: string): Promise<PluginCommandHint[]> {
  const result = await requestCommandHints();
  if (result.isDisabled) return [];
  hintStyle = result.style;

  const hidden = new Set(result.hidden);
  const hints: PluginCommandHint[] = (result.items || []).map(({ command, description, isPinned }) => (
    { pluginCommand: command, description, isPinned }
  ));
  const known = new Set(hints.map(({ pluginCommand }) => pluginCommand));
  getPluginCommands().forEach(({ name, description }) => {
    const pluginCommand = `.${name}`;
    if (!known.has(pluginCommand) && !hidden.has(pluginCommand)) hints.push({ pluginCommand, description });
  });

  return hints.filter(({ pluginCommand }) => pluginCommand.toLowerCase().startsWith(query.toLowerCase()));
}

// The site does the work of these on its own, see `nativeCores.ts`
const REPLACED_CORES_REGEX = /com\.textanimation\.TextAnimationCore|cpb\.CpbNative/;

// Such plugins carry compiled Android code, which has nothing to run on outside Android
export function getIsAndroidOnly(plugin: PluginInfo) {
  if (plugin.lang !== 'python' || REPLACED_CORES_REGEX.test(plugin.code)) return false;
  return /DexClassLoader|dalvik\.system|classes\.dex|\bdex_(?:data|bytes|b64)\b/i.test(plugin.code)
    || getHasOnlyJavaHooks(plugin);
}

// Replaces methods of the Android app and does nothing else
function getHasOnlyJavaHooks(plugin: PluginInfo) {
  const state = runtime.get(plugin.id);
  return Boolean(state?.isLoaded) && !state.hasSendHooks && !state.hooks?.length
    && !menuItems.some(({ pluginId }) => pluginId === plugin.id)
    && /\bhook_(?:method|all_methods|all_constructors)\(/.test(plugin.code);
}

export function getPlugins() {
  return plugins;
}

export function getPluginRuntime(id: string) {
  return runtime.get(id);
}

export function getPluginMenuItems() {
  return menuItems;
}

export function subscribeToPlugins(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isPythonPlugin(code: string) {
  return /^__id__\s*=|\bBasePlugin\b|^\s*from\s+[\w.]+\s+import\s/m.test(code);
}

function parsePythonMeta(code: string) {
  const meta: Record<string, string> = {};
  const metaRegex
    = /^__(id|name|description|author|version|icon)__\s*=\s*\(?\s*("""|'''|['"])((?:\\[\s\S]|(?!\2)[\s\S])*)\2/gm;
  let match: RegExpExecArray | null;
  while ((match = metaRegex.exec(code))) {
    meta[match[1]] ??= match[3].replace(/\\(['"\\])/g, '$1').replace(/\\n/g, '\n');
  }
  return meta;
}

export function parsePluginMeta(code: string) {
  const meta: Record<string, string> = {};
  const headerRegex = /^\s*\/\/\s*@(\w+)\s+(.+?)\s*$/gm;
  let match: RegExpExecArray | null;
  while ((match = headerRegex.exec(code))) {
    meta[match[1].toLowerCase()] ??= match[2];
  }

  return {
    id: meta.id,
    name: meta.name,
    version: meta.version,
    author: meta.author,
    description: meta.description,
    icon: meta.icon,
  };
}

export function parsePlugin(code: string): PluginInfo {
  const lang: PluginLang = isPythonPlugin(code) ? 'python' : 'js';
  const meta = lang === 'python' ? parsePythonMeta(code) : parsePluginMeta(code);
  if (!meta.id && !meta.name) {
    throw new Error(lang === 'python'
      ? 'В плагине нет строки __id__ = "..."'
      : 'В начале плагина нужна строка «// @name Название» (и лучше «// @id my_plugin»).');
  }

  const id = (meta.id || meta.name).trim().toLowerCase().replace(/[^\w-]+/g, '_');
  return {
    id,
    lang,
    name: meta.name || id,
    version: meta.version,
    author: meta.author,
    description: meta.description?.trim(),
    icon: meta.icon,
    code,
    isEnabled: true,
    storage: {},
  };
}

export function installPlugin(code: string, sourceUrl?: string, isEnabled = true): PluginInfo {
  const parsed = parsePlugin(code);
  const { id } = parsed;
  const existing = plugins.find((plugin) => plugin.id === id);
  const plugin: PluginInfo = {
    ...parsed, sourceUrl, isEnabled, storage: existing?.storage || {},
  };

  plugins = existing
    ? plugins.map((current) => (current.id === id ? plugin : current))
    : [...plugins, plugin];
  savePlugins();

  unloadInSandbox(id);
  updateTlBridge();
  if (isEnabled) loadInSandbox(plugin);
  notify();

  return plugin;
}

export async function installPluginFromUrl(url: string) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Не удалось скачать плагин (HTTP ${response.status})`);
  }

  return installPlugin(await response.text(), url);
}

export function setPluginEnabled(id: string, isEnabled: boolean) {
  plugins = plugins.map((plugin) => (plugin.id === id ? { ...plugin, isEnabled } : plugin));
  savePlugins();

  updateTlBridge();
  const plugin = plugins.find((current) => current.id === id);
  if (isEnabled && plugin) {
    loadInSandbox(plugin);
  } else {
    unloadInSandbox(id);
  }
  notify();
}

export function removePlugin(id: string) {
  plugins = plugins.filter((plugin) => plugin.id !== id);
  savePlugins();
  removeCode(id);
  localStorage.removeItem(`${DATA_KEY_PREFIX}${id}`);
  unloadInSandbox(id);
  updateTlBridge();
  notify();
}

export function getPluginCommands() {
  return plugins
    .filter((plugin) => plugin.isEnabled)
    .flatMap((plugin) => runtime.get(plugin.id)?.commands || []);
}

export function getPluginSettings(id: string, subId?: number) {
  return requestSandbox<PluginSettingItem[]>({ type: 'getSettings', id, subId }, []);
}

export async function sendPluginSettingsEvent(id: string, key: string | undefined, value: unknown, cbId?: number) {
  await requestSandbox({
    type: 'settingsEvent', id, key, value, cbId,
    // The plugin may be asking the user something
  }, undefined, true);
}

export function clickPluginMenuItem(item: PluginMenuItem, context: { chatId?: string; messageId?: number }) {
  const global = getGlobal();
  const message = context.chatId && context.messageId
    ? selectChatMessage(global, context.chatId, context.messageId) : undefined;

  postToSandbox({
    type: 'menuClick',
    pluginId: item.pluginId,
    itemId: item.itemId,
    context: {
      chatId: context.chatId,
      message: message ? buildPluginMessage(message) : undefined,
      cache: buildContext(context.chatId, message?.senderId),
    },
  });
}

function getIsAnyPluginLoading() {
  return isStartRequested && plugins.some(({ id, isEnabled }) => {
    const state = runtime.get(id);
    return isEnabled && !state?.isLoaded && !state?.error;
  });
}

// A command typed while plugins are starting must not leak into the chat as a plain message
async function waitForPlugins() {
  if (!getIsAnyPluginLoading()) return;
  getActions().showNotification({ message: 'Плагины запускаются, команда выполнится через пару секунд' });
  await new Promise<void>((resolve) => {
    const timer = setTimeout(finish, LOADING_TIMEOUT);
    const unsubscribe = subscribeToPlugins(() => {
      if (!getIsAnyPluginLoading()) finish();
    });
    function finish() {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    }
  });
}

export async function processOutgoingMessage(message: PluginOutgoingMessage): Promise<OutgoingResult> {
  lastOwnSend = { chatId: message.chatId, sentAt: Date.now() };
  if (/^\.\p{L}/u.test(message.text)) await waitForPlugins();

  const hasHandlers = plugins.some((plugin) => {
    const state = plugin.isEnabled ? runtime.get(plugin.id) : undefined;
    return state && (state.hasSendHooks || state.commands.length);
  });
  if (!hasHandlers || !isSandboxReady) {
    return {};
  }

  const reqId = ++requestSeq;
  const replied = message.replyToId ? selectChatMessage(getGlobal(), message.chatId, message.replyToId) : undefined;
  postToSandbox({
    type: 'outgoing',
    reqId,
    message: {
      ...message, context: buildContext(message.chatId), replyTo: replied && buildPluginMessage(replied),
    },
  });

  return new Promise((resolve) => {
    pendingOutgoing.set(reqId, resolve);
    setTimeout(() => {
      if (!pendingOutgoing.delete(reqId)) return;
      getActions().showNotification({ message: 'Плагины не ответили вовремя, сообщение отправлено как есть' });
      resolve({});
    }, OUTGOING_TIMEOUT);
  });
}

export function dispatchMessageEdit(oldMessage: ApiMessage, chatId: string, id: number) {
  if (!isSandboxReady || !isCurrentTabMaster() || chatId === SERVICE_NOTIFICATIONS_USER_ID) return;
  const message = selectChatMessage(getGlobal(), chatId, id);
  // What disappears on its own leaves no history
  if (!message || message.ttlPeriod || message.content.ttlSeconds || message.isProtected) return;

  postToSandbox({
    type: 'edit',
    message: {
      ...buildPluginMessage(message), oldText: oldMessage.content.text?.text || '', editDate: message.editDate,
    },
  });
}

export function dispatchIncomingMessage(message: ApiMessage) {
  if (!isSandboxReady || !isCurrentTabMaster() || !plugins.some((plugin) => plugin.isEnabled)) return;
  // Login codes arrive from this chat, plugins never see it
  if (message.chatId === SERVICE_NOTIFICATIONS_USER_ID) return;

  postToSandbox({
    type: 'message',
    message: { ...buildPluginMessage(message), context: buildContext(message.chatId, message.senderId) },
  });
}

function buildPluginMessage(message: ApiMessage) {
  const global = getGlobal();
  const sender = message.senderId ? selectUser(global, message.senderId) : undefined;
  const chat = selectChat(global, message.chatId);

  return {
    id: message.id,
    chatId: message.chatId,
    senderId: message.senderId,
    senderName: sender ? buildUserName(sender) : chat?.title,
    chatTitle: chat ? buildChatTitle(chat) : undefined,
    isPrivate: chat?.type === 'chatTypePrivate',
    isOutgoing: message.isOutgoing,
    date: message.date,
    text: message.content.text?.text || '',
    hasMedia: Object.entries(message.content).some(([key, value]) => key !== 'text' && value),
    replyToId: message.replyInfo?.type === 'message' ? message.replyInfo.replyToMsgId : undefined,
    isDeleted: message.isDeletedByOthers,
  };
}

function buildUserName(user: ApiUser) {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || user.usernames?.[0]?.username || user.id;
}

function buildChatTitle(chat: ApiChat) {
  return chat.title;
}

function buildPublicUser(user: ApiUser) {
  return {
    id: user.id,
    name: buildUserName(user),
    firstName: user.firstName,
    lastName: user.lastName,
    username: user.usernames?.[0]?.username,
    isBot: user.type === 'userTypeBot',
  };
}

const CHAT_TYPES: Record<string, string> = {
  chatTypePrivate: 'private',
  chatTypeSecret: 'private',
  chatTypeBasicGroup: 'basic',
  chatTypeSuperGroup: 'supergroup',
  chatTypeChannel: 'channel',
};

function buildPublicChat(chat: ApiChat) {
  return {
    id: chat.id,
    title: buildChatTitle(chat),
    type: CHAT_TYPES[chat.type] || 'private',
    username: chat.usernames?.[0]?.username,
  };
}

function buildContext(chatId?: string, senderId?: string) {
  const global = getGlobal();
  const me = global.currentUserId ? selectUser(global, global.currentUserId) : undefined;
  const users = [chatId, senderId]
    .map((id) => (id ? selectUser(global, id) : undefined))
    .filter(Boolean)
    .map(buildPublicUser);
  const chat = chatId ? selectChat(global, chatId) : undefined;

  return {
    me: me ? buildPublicUser(me) : undefined,
    users,
    chats: chat ? [buildPublicChat(chat)] : [],
  };
}

function resolveChat(chatId: string) {
  if (chatId === SERVICE_NOTIFICATIONS_USER_ID) return undefined;
  const global = getGlobal();
  const chat = selectChat(global, chatId);
  if (chat || !chatId.startsWith('-')) return chat;

  // Plugins written for Android pass dialog ids without the channel prefix, so try the other form
  const raw = BigInt(chatId);
  const alternative = raw < -CHANNEL_ID_BASE ? String(raw + CHANNEL_ID_BASE) : String(raw - CHANNEL_ID_BASE);
  return selectChat(global, alternative);
}

function buildFormattedText(text: string, options?: { html?: string }) {
  if (!options?.html) return { text, entities: undefined };

  const html = options.html
    .replace(/<tg-spoiler>|<span class="tg-spoiler">/g, '<span data-entity-type="MessageEntitySpoiler">')
    .replace(/<\/tg-spoiler>/g, '</span>');
  return parseHtmlAsFormattedText(html, false, true);
}

async function fetchPluginHistory(chatId: string, limit: number, offsetId?: number) {
  const chat = resolveChat(chatId);
  if (!chat) throw new Error(`Чат ${chatId} не найден`);

  const result: { messages: ApiMessage[]; users: ApiUser[] } | undefined = await invokeApi('fetchMessages', {
    chat,
    threadId: MAIN_THREAD_ID,
    offsetId: offsetId || undefined,
    limit: Math.min(Math.max(limit, 1), MAX_HISTORY),
  });
  if (!result) return { messages: [], context: buildContext(chat.id) };

  return {
    messages: result.messages.map(buildPluginMessage),
    context: {
      ...buildContext(chat.id),
      users: result.users.map(buildPublicUser),
    },
  };
}

function getIsDisappearing(url: string) {
  const [, id] = url.match(/(\d+)/)!;
  return Object.values(getGlobal().messages.byChatId).some(({ byId }) => Object.values(byId).some(({ content }) => (
    content.disappearing?.photo?.id === id || content.disappearing?.video?.id === id
  )));
}

async function downloadPluginFile(url: string) {
  if (!/^(photo\d+\?size=\w|document\d+)$/.test(url)) throw new Error('Неизвестный файл');
  if (getIsDisappearing(url)) throw new Error('Исчезающие фото и видео плагинам недоступны');
  const result = await invokeApi('downloadMedia', { url, mediaFormat: ApiMediaFormat.BlobUrl });
  const { dataBlob } = result || {};
  if (!dataBlob) throw new Error('Файл не скачался');
  const blob: Blob = typeof dataBlob === 'string' ? await (await fetch(dataBlob)).blob() : dataBlob;

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1] || '');
    reader.onerror = () => reject(new Error('Файл не прочитался'));
    reader.readAsDataURL(blob);
  });
}

/** What a plugin sends by itself, not as an answer to a command, should not take the reader to the bottom of a chat */
function noteOwnlessSend(chatId: string) {
  if (lastOwnSend?.chatId === chatId && Date.now() - lastOwnSend.sentAt < COMMAND_ANSWER_TIME) return;
  ownlessSends.set(chatId, Date.now());
}

export function takeOwnlessSend(chatId: string) {
  const sentAt = ownlessSends.get(chatId);
  ownlessSends.delete(chatId);
  return Boolean(sentAt) && Date.now() - sentAt < OWNLESS_SEND_TTL;
}

async function sendPluginFile(
  chatId: string, filename: string, mimeType: string, base64: string, caption: string,
  options?: { replyTo?: number; asFile?: boolean; html?: string },
) {
  const chat = resolveChat(chatId);
  if (!chat) throw new Error(`Чат ${chatId} не найден`);

  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const attachment = await buildAttachment(filename, new Blob([bytes], { type: mimeType }), {
    shouldSendAsFile: options?.asFile || undefined,
  });
  const { text, entities } = buildFormattedText(caption, options);
  noteOwnlessSend(chat.id);
  getActions().sendMessages({
    sendParams: [{
      chat,
      text,
      entities,
      attachments: [attachment],
      lastMessageId: selectChatLastMessageId(getGlobal(), chat.id),
      replyInfo: options?.replyTo ? { type: 'message', replyToMsgId: options.replyTo } : undefined,
    }],
  });
  return true;
}

// Links that sign in, connect a proxy or pay stay out of reach of plugins
const PLUGIN_TG_LINK_REGEX = /^tg:\/\/(resolve|user|openmessage|privatepost|join|addstickers|addemoji|settings)\b/i;
const CLOSED_LINK_REGEX = /\.\w+\/(login|proxy|socks|confirmphone|\$|invoice)/i;

function openPluginUrl(url: string) {
  const isTelegramSite = /^https?:\/\/(t|telegram)\.(me|dog)\//i.test(url);
  if (PLUGIN_TG_LINK_REGEX.test(url) || (isTelegramSite && !CLOSED_LINK_REGEX.test(url))) {
    getActions().openTelegramLink({ url });
    return true;
  }
  if (!/^https?:\/\//i.test(url) || isTelegramSite) throw new Error('Такую ссылку плагин открыть не может');
  getActions().openUrl({ url });
  return true;
}

async function sharePluginFile(name: string, mimeType: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const file = new File([bytes], name, { type: mimeType });
  // Sharing needs a tap, and the one that started this is long gone
  if (!await askInDialog(`Плагин приготовил файл «${name}»`, 'Сохранить')) return false;
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch(() => undefined);
  } else {
    const url = URL.createObjectURL(file);
    download(url, name);
    setTimeout(() => URL.revokeObjectURL(url), BLOB_URL_TTL);
  }
  return true;
}

export function takeOpenedPluginId() {
  const id = openedPluginId;
  openedPluginId = undefined;
  return id;
}

function callHostMethod(method: string, rawArgs: unknown[]): unknown {
  const global = getGlobal();
  // A number finds the same chat as a string does, but passes by the checks of the id
  const args = PEER_METHODS.has(method) ? [String(rawArgs[0]), ...rawArgs.slice(1)] : rawArgs;

  switch (method) {
    case 'sendMessage': {
      const [chatId, text, options] = args as [string, string, {
        replyTo?: number; html?: string; silent?: boolean; entities?: ApiMessageEntity[];
      }];
      const chat = resolveChat(chatId);
      if (!chat) throw new Error(`Чат ${chatId} не найден`);
      if (!text.trim()) throw new Error('Пустой текст');

      const formatted = buildFormattedText(text, options);
      noteOwnlessSend(chat.id);
      getActions().sendMessages({
        sendParams: [{
          chat,
          text: formatted.text,
          entities: formatted.entities || options?.entities,
          isSilent: options?.silent || undefined,
          lastMessageId: selectChatLastMessageId(global, chat.id),
          replyInfo: options?.replyTo ? { type: 'message', replyToMsgId: options.replyTo } : undefined,
        }],
      });
      return true;
    }
    case 'editMessage': {
      const [chatId, messageId, text, options] = args as [string, number, string, { html?: string }];
      const chat = resolveChat(chatId);
      const message = chat ? selectChatMessage(global, chat.id, messageId) : undefined;
      if (!chat || !message) throw new Error('Сообщение не найдено');

      const formatted = buildFormattedText(text, options);
      return invokeApi('editMessage', {
        chat, message, text: formatted.text, entities: formatted.entities,
      }).then(() => true);
    }
    case 'toast': {
      const [text] = args as [string];
      getActions().showNotification({ message: text });
      return true;
    }
    case 'openUrl': {
      const [url] = args as [string];
      return openPluginUrl(url);
    }
    case 'openChat': {
      const [chatId] = args as [string];
      const chat = resolveChat(chatId);
      if (chat) getActions().openChat({ id: chat.id, shouldReplaceHistory: true });
      return Boolean(chat);
    }
    case 'openPluginSettings': {
      const [id] = args as [string];
      openedPluginId = id;
      getActions().openSettingsScreen({ screen: SettingsScreens.Plugins });
      return true;
    }
    case 'shareFile': {
      const [name, mimeType, base64] = args as [string, string, string];
      return sharePluginFile(name, mimeType, base64);
    }
    case 'nativeCore': {
      return handleNativeCore(...args as Parameters<typeof handleNativeCore>);
    }
    case 'copyToClipboard': {
      const [text] = args as [string];
      return copyTextToClipboard(text);
    }
    case 'alert': {
      const [dialog] = args as [PluginDialog];
      return showPluginDialog(dialog);
    }
    case 'invokeTl': {
      const [request] = args as [PluginTlObject];
      return invokeApi('invokePluginRequest', { request });
    }
    case 'downloadFile': {
      const [url] = args as [string];
      return downloadPluginFile(url);
    }
    case 'sendFile': {
      return sendPluginFile(...args as Parameters<typeof sendPluginFile>);
    }
    case 'setDraft': {
      const [text] = args as [string];
      const chatId = selectCurrentMessageList(global)?.chatId;
      if (chatId) getActions().openChatWithDraft({ chatId, text: { text } });
      return true;
    }
    case 'getMe': {
      const me = global.currentUserId ? selectUser(global, global.currentUserId) : undefined;
      return me ? buildPublicUser(me) : undefined;
    }
    case 'getUser': {
      const [userId] = args as [string];
      const user = selectUser(global, userId);
      if (!user) return undefined;
      const status = selectUserStatus(global, userId);
      return { ...buildPublicUser(user), isOnline: isUserOnline(user, status), lastSeen: status?.wasOnline };
    }
    case 'getChat': {
      const [chatId] = args as [string];
      const chat = selectChat(global, chatId);
      return chat ? {
        ...buildPublicChat(chat),
        isPrivate: chat.type === 'chatTypePrivate',
      } : undefined;
    }
    case 'getHistory': {
      const [chatId, limit] = args as [string, number];
      const byId = chatId === SERVICE_NOTIFICATIONS_USER_ID ? undefined : selectChatMessages(global, chatId);
      if (!byId) return [];
      return Object.values(byId)
        .sort((a, b) => b.id - a.id)
        .slice(0, Math.min(Math.max(limit, 1), MAX_HISTORY))
        .reverse()
        .map(buildPluginMessage);
    }
    case 'fetchHistory': {
      const [chatId, limit, offsetId] = args as [string, number, number];
      return fetchPluginHistory(chatId, limit, offsetId);
    }
    case 'setRules': {
      const [id, rules] = args as [string, AnyLiteral];
      if (plugins.some((plugin) => plugin.id === id && plugin.isEnabled)) setPluginRules(id, rules);
      return true;
    }
    case 'showWindow': {
      showPluginWindow(args[0] as PluginWindow);
      return true;
    }
    case 'saveFiles': {
      pluginFiles = args[0] as PluginFiles;
      return savePluginFiles(pluginFiles);
    }
    case 'setWindowPage': {
      const [viewId, page] = args as [number, PluginPage];
      pluginPages.set(viewId, page);
      return true;
    }
    case 'closeWindow': {
      closePluginWindow(Number(args[0]));
      return true;
    }
    case 'setLook': {
      const [id, look] = args as [string, AnyLiteral];
      const owner = plugins.find((plugin) => plugin.id === id && plugin.isEnabled);
      return owner ? setPluginLook(id, owner.name, look) : false;
    }
    case 'getFeatures': {
      return getPluginFeatures();
    }
    case 'setFeatures':
    case 'setPresence':
    case 'setTexts': {
      const [id, value] = args as [string, AnyLiteral | undefined];
      if (!plugins.some((plugin) => plugin.id === id && plugin.isEnabled)) return false;
      if (method === 'setFeatures') {
        setPluginFeatures(id, value || {});
      } else if (method === 'setPresence') {
        setPluginPresence(id, value || {});
      } else {
        setPluginTexts(id, value || {});
        refreshTranslations();
      }
      return true;
    }
    case 'getKeepDeleted': {
      return getIsFeatureOn('keepDeleted');
    }
    case 'setKeepDeleted': {
      const [isOn] = args as [boolean];
      setFeature('keepDeleted', isOn === true);
      return true;
    }
    case 'getDeleted': {
      const [chatId] = args as [string];
      return getKeptMessages(chatId).then((messages) => messages.map(buildPluginMessage));
    }
    case 'clearDeleted': {
      const [chatId] = args as [string];
      // eslint-disable-next-line tt-multitab/set-global-only-variable
      setGlobal(clearKeptMessages(global, chatId));
      return true;
    }
    case 'setStorage': {
      const [id, storage] = args as [string, Record<string, unknown>];
      plugins = plugins.map((plugin) => (plugin.id === id ? { ...plugin, storage } : plugin));
      schedulePluginDataSave(id);
      return true;
    }
    default:
      throw new Error(`Неизвестный метод ${method}`);
  }
}

function handleSandboxMessage(e: MessageEvent) {
  if (!iframe || e.source !== iframe.contentWindow) return;
  const data = e.data as AnyLiteral | undefined;
  if (!data || typeof data !== 'object') return;

  switch (data.type) {
    case 'ready': {
      isSandboxReady = true;
      runtime.clear();
      menuItems = [];
      pluginWindows = [];
      updateTlBridge();
      if (pluginFiles) postToSandbox({ type: 'files', files: pluginFiles });
      sortByDependencies(plugins.filter((plugin) => plugin.isEnabled)).forEach(loadInSandbox);
      notify();
      break;
    }
    case 'loaded': {
      const state = getRuntime(data.id);
      state.isLoaded = !data.error;
      state.error = data.error;
      state.commands = data.commands || [];
      state.hasSendHooks = Boolean(data.hasSendHooks);
      state.hasSettings = Boolean(data.hasSettings);
      state.hooks = data.hooks || [];
      sendHookNames();
      hintsCache = undefined;
      if (data.error) state.logs = [...state.logs, `error: ${data.error}`].slice(-MAX_LOGS);
      notify();
      break;
    }
    case 'log': {
      addLog(data.id, `${data.level}: ${data.text}`);
      break;
    }
    case 'hung': {
      restartSandbox(data.id);
      break;
    }
    case 'pyEvent': {
      if (data.event === 'menuItems') {
        menuItems = [...menuItems.filter(({ isJs }) => isJs), ...(data.payload || [])];
      }
      notify();
      break;
    }
    case 'jsMenuItems': {
      menuItems = [
        ...menuItems.filter(({ pluginId }) => pluginId !== data.id),
        ...data.items.map((item: AnyLiteral) => ({ ...item, pluginId: data.id, isJs: true })),
      ];
      notify();
      break;
    }
    case 'outgoingResult': {
      const resolve = pendingOutgoing.get(data.reqId);
      if (!resolve) break;
      pendingOutgoing.delete(data.reqId);
      resolve(data.result || {});
      break;
    }
    case 'commandHints':
    case 'settings':
    case 'settingsEventDone': {
      const resolve = pendingRequests.get(data.reqId);
      if (!resolve) break;
      pendingRequests.delete(data.reqId);
      resolve(data.type === 'settings' ? data.items : data.result);
      break;
    }
    case 'call': {
      const { reqId, method, args } = data;
      new Promise((resolve) => {
        resolve(callHostMethod(method, args));
      }).then((result) => {
        postToSandbox({ type: 'callResult', reqId, result });
      }, (err: unknown) => {
        postToSandbox({ type: 'callResult', reqId, error: err instanceof Error ? err.message : String(err) });
      });
      break;
    }
  }
}
