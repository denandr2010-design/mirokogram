import { getActions, getGlobal } from '../global';

import type { ApiChat, ApiMessage, ApiUser } from '../api/types';

import { selectChat, selectChatLastMessageId, selectChatMessages, selectUser } from '../global/selectors';
import { isCurrentTabMaster } from '../util/establishMultitabRole';

export type PluginCommand = {
  name: string;
  description: string;
};

export type PluginInfo = {
  id: string;
  name: string;
  version?: string;
  author?: string;
  description?: string;
  sourceUrl?: string;
  code: string;
  isEnabled: boolean;
  storage: Record<string, unknown>;
};

export type PluginRuntimeState = {
  isLoaded: boolean;
  commands: PluginCommand[];
  hasSendHooks: boolean;
  error?: string;
  logs: string[];
};

export type PluginOutgoingMessage = {
  chatId: string;
  text: string;
};

type OutgoingResult = {
  text?: string;
  cancel?: boolean;
};

const STORAGE_KEY = 'tt-plugins';
const SANDBOX_URL = './plugin-sandbox.html';
const OUTGOING_TIMEOUT = 20000;
const MAX_LOGS = 50;
const MAX_HISTORY = 100;

let plugins: PluginInfo[] = readPlugins();
const runtime = new Map<string, PluginRuntimeState>();
const listeners = new Set<NoneToVoidFunction>();
const pendingOutgoing = new Map<number, (result: OutgoingResult) => void>();

let iframe: HTMLIFrameElement | undefined;
let isSandboxReady = false;
let outgoingSeq = 0;

function readPlugins(): PluginInfo[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) as PluginInfo[] : [];
  } catch {
    return [];
  }
}

function savePlugins() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plugins));
  } catch {
    // Storage is full or unavailable: plugins stay installed until reload
  }
}

function notify() {
  listeners.forEach((listener) => listener());
}

function postToSandbox(message: AnyLiteral) {
  iframe?.contentWindow?.postMessage(message, '*');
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
  postToSandbox({
    type: 'load', id: plugin.id, code: plugin.code, storage: plugin.storage,
  });
}

function unloadInSandbox(id: string) {
  runtime.delete(id);
  if (isSandboxReady) postToSandbox({ type: 'unload', id });
}

export function initPluginHost() {
  if (iframe) return;

  iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.tabIndex = -1;
  iframe.style.display = 'none';
  iframe.src = SANDBOX_URL;
  window.addEventListener('message', handleSandboxMessage);
  document.body.appendChild(iframe);
}

export function getPlugins() {
  return plugins;
}

export function getPluginRuntime(id: string) {
  return runtime.get(id);
}

export function subscribeToPlugins(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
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
  };
}

export function installPlugin(code: string, sourceUrl?: string): PluginInfo {
  if (/\bBasePlugin\b|^\s*from\s+[\w.]+\s+import\s/m.test(code)) {
    throw new Error('Это похоже на Python-плагин exteraGram. Здесь работают только JS-плагины.');
  }

  const meta = parsePluginMeta(code);
  if (!meta.id && !meta.name) {
    throw new Error('В начале плагина нужна строка «// @name Название» (и лучше «// @id my_plugin»).');
  }

  const id = (meta.id || meta.name).trim().toLowerCase().replace(/[^\w-]+/g, '_');
  const existing = plugins.find((plugin) => plugin.id === id);
  const plugin: PluginInfo = {
    id,
    name: meta.name || id,
    version: meta.version,
    author: meta.author,
    description: meta.description,
    sourceUrl,
    code,
    isEnabled: true,
    storage: existing?.storage || {},
  };

  plugins = existing
    ? plugins.map((current) => (current.id === id ? plugin : current))
    : [...plugins, plugin];
  savePlugins();

  unloadInSandbox(id);
  loadInSandbox(plugin);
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
  unloadInSandbox(id);
  notify();
}

export function getPluginCommands() {
  return plugins
    .filter((plugin) => plugin.isEnabled)
    .flatMap((plugin) => runtime.get(plugin.id)?.commands || []);
}

export function processOutgoingMessage(message: PluginOutgoingMessage): Promise<OutgoingResult> {
  const hasHandlers = plugins.some((plugin) => {
    const state = plugin.isEnabled ? runtime.get(plugin.id) : undefined;
    return state && (state.hasSendHooks || state.commands.length);
  });
  if (!hasHandlers || !isSandboxReady) {
    return Promise.resolve({});
  }

  const reqId = ++outgoingSeq;
  postToSandbox({ type: 'outgoing', reqId, message });

  return new Promise((resolve) => {
    pendingOutgoing.set(reqId, resolve);
    setTimeout(() => {
      if (!pendingOutgoing.delete(reqId)) return;
      getActions().showNotification({ message: 'Плагины не ответили вовремя, сообщение отправлено как есть' });
      resolve({});
    }, OUTGOING_TIMEOUT);
  });
}

export function dispatchIncomingMessage(message: ApiMessage) {
  if (!isSandboxReady || !isCurrentTabMaster() || !plugins.some((plugin) => plugin.isEnabled)) return;

  postToSandbox({ type: 'message', message: buildPluginMessage(message) });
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
    hasMedia: Object.keys(message.content).some((key) => key !== 'text'),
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

function callHostMethod(method: string, args: unknown[]) {
  const global = getGlobal();

  switch (method) {
    case 'sendMessage': {
      const [chatId, text, options] = args as [string, string, { replyTo?: number }];
      const chat = selectChat(global, chatId);
      if (!chat) throw new Error(`Чат ${chatId} не найден`);
      if (!text.trim()) throw new Error('Пустой текст');

      getActions().sendMessages({
        sendParams: [{
          chat,
          text,
          lastMessageId: selectChatLastMessageId(global, chatId),
          replyInfo: options?.replyTo ? { type: 'message', replyToMsgId: options.replyTo } : undefined,
        }],
      });
      return true;
    }
    case 'toast': {
      const [text] = args as [string];
      getActions().showNotification({ message: text });
      return true;
    }
    case 'getMe': {
      const me = global.currentUserId ? selectUser(global, global.currentUserId) : undefined;
      return me ? buildPublicUser(me) : undefined;
    }
    case 'getUser': {
      const [userId] = args as [string];
      const user = selectUser(global, userId);
      return user ? buildPublicUser(user) : undefined;
    }
    case 'getChat': {
      const [chatId] = args as [string];
      const chat = selectChat(global, chatId);
      return chat ? {
        id: chat.id,
        title: buildChatTitle(chat),
        isPrivate: chat.type === 'chatTypePrivate',
        username: chat.usernames?.[0]?.username,
      } : undefined;
    }
    case 'getHistory': {
      const [chatId, limit] = args as [string, number];
      const byId = selectChatMessages(global, chatId);
      if (!byId) return [];
      return Object.values(byId)
        .sort((a, b) => b.id - a.id)
        .slice(0, Math.min(Math.max(limit, 1), MAX_HISTORY))
        .reverse()
        .map(buildPluginMessage);
    }
    case 'setStorage': {
      const [id, storage] = args as [string, Record<string, unknown>];
      plugins = plugins.map((plugin) => (plugin.id === id ? { ...plugin, storage } : plugin));
      savePlugins();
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
      plugins.filter((plugin) => plugin.isEnabled).forEach(loadInSandbox);
      notify();
      break;
    }
    case 'loaded': {
      const state = getRuntime(data.id);
      state.isLoaded = !data.error;
      state.error = data.error;
      state.commands = data.commands || [];
      state.hasSendHooks = Boolean(data.hasSendHooks);
      if (data.error) state.logs = [...state.logs, `error: ${data.error}`].slice(-MAX_LOGS);
      notify();
      break;
    }
    case 'log': {
      addLog(data.id, `${data.level}: ${data.text}`);
      break;
    }
    case 'outgoingResult': {
      const resolve = pendingOutgoing.get(data.reqId);
      if (!resolve) break;
      pendingOutgoing.delete(data.reqId);
      resolve(data.result || {});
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
