import { getActions, getGlobal, setGlobal } from '../global';

import type { ApiMessage } from '../api/types';
import type { EditVersion } from './messageEdits';

import { selectUser } from '../global/selectors';
import { copyTextToClipboard } from '../util/clipboard';
import { clearKeptMessages, describeMessage, getKeptMessages } from './deletedMessages';
import {
  getFeatureText, getIsFeatureOn, setFeature, subscribeToFeatures,
} from './features';
import {
  addEditHistories, clearEdits, getEditVersions, loadEdits,
} from './messageEdits';
import {
  askInDialog, getPlugins, removePlugin, showPluginDialog, subscribeToPlugins,
} from './pluginHost';
import { setPluginRules } from './pluginRules';

export type HiddenPerson = { name: string; inGroups: boolean; dialog: boolean };
type Hiding = { filters: string[]; people: Record<string, HiddenPerson> };

const STORAGE_KEY = 'mirokogram-hiding';
// No plugin can have such an id
const OWN_RULES_ID = '#app';
const OLD_PLUGIN_ID = 're_mirokogram';
const POSITIVE = -1;
const NEUTRAL = -3;
const MAX_LISTED = 100;

let hiding = readHiding();
const listeners = new Set<NoneToVoidFunction>();

function readHiding(): Hiding {
  try {
    return { filters: [], people: {}, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
  } catch {
    return { filters: [], people: {} };
  }
}

export function initMessageTools() {
  void loadEdits();
  subscribeToFeatures(applyRules);
  takeOverPlugin();
  subscribeToPlugins(takeOverPlugin);
  applyRules();
}

export function getHiding() {
  return hiding;
}

export function subscribeToHiding(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setHiding(newHiding: Hiding) {
  hiding = newHiding;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(hiding));
  } catch {
    // Storage is unavailable: the lists stay until reload
  }
  applyRules();
  listeners.forEach((listener) => listener());
}

function applyRules() {
  const people = Object.entries(hiding.people);
  setPluginRules(OWN_RULES_ID, {
    patterns: getIsFeatureOn('messageFilters') ? hiding.filters : [],
    hiddenInGroups: people.filter(([, { inGroups }]) => inGroups).map(([id]) => id),
    hiddenDialogs: people.filter(([, { dialog }]) => dialog).map(([id]) => id),
    isSilent: getIsFeatureOn('alwaysSilent'),
    deletedMark: getFeatureText('deletedMark').trim(),
    isDeletedMarkRed: getIsFeatureOn('deletedMarkRed'),
    isDeletedOpaque: getIsFeatureOn('deletedOpaque'),
  });
}

// All of this was a plugin at first. Whoever has installed it keeps the lists and settings, but not the doubled menus
function takeOverPlugin() {
  const plugin = getPlugins().find(({ id }) => id === OLD_PLUGIN_ID);
  if (!plugin) return;

  const {
    filters = [], people = {}, edits = {}, mark, redMark, translucent, quote, saveEdits, silent, filtersOn,
  } = plugin.storage as AnyLiteral;
  removePlugin(OLD_PLUGIN_ID);
  addEditHistories(Object.entries(edits as Record<string, AnyLiteral>).map(([key, { versions, last }]) => (
    [key, { versions: versions as EditVersion[], lastDate: last }]
  )));
  if (mark && mark !== 'удалено') setFeature('deletedMark', String(mark));
  if (redMark) setFeature('deletedMarkRed', true);
  if (translucent === false) setFeature('deletedOpaque', true);
  if (quote === false) setFeature('quoteDeleted', false);
  if (saveEdits === false) setFeature('saveEdits', false);
  if (silent) setFeature('alwaysSilent', true);
  if (filtersOn === false) setFeature('messageFilters', false);
  setHiding({
    filters: Array.from(new Set([...hiding.filters, ...filters])), people: { ...people, ...hiding.people },
  });
  getActions().showNotification({ message: 're:Mirokogram теперь встроен в приложение, плагин убран' });
}

function formatDate(seconds: number) {
  return new Date(seconds * 1000).toLocaleString('ru', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

export async function showEditHistory(message: ApiMessage) {
  const versions = getEditVersions(message.chatId, message.id);
  if (!versions) return;
  const { button } = await showPluginDialog({
    title: 'История правок',
    message: [
      ...versions.map(({ text, date }) => `${formatDate(date)}\n${text}`),
      `Сейчас\n${message.content.text?.text || '[без текста]'}`,
    ].join('\n\n'),
    negative: 'Закрыть',
    positive: 'Скопировать первый',
  });
  if (button !== POSITIVE) return;
  copyTextToClipboard(versions[0].text);
  getActions().showNotification({ message: 'Скопировано' });
}

export async function askToClearEdits() {
  if (await askInDialog('Стереть всю историю правок? Вернуть её не получится.', 'Стереть')) clearEdits();
}

export async function showDeletedInChat(chatId: string) {
  const messages = await getKeptMessages(chatId);
  if (!messages.length) {
    getActions().showNotification({ message: 'Удалённых сообщений здесь пока нет' });
    return;
  }
  const { button } = await showPluginDialog({
    title: `Удалённые: ${messages.length}`,
    message: messages.slice(-MAX_LISTED).map((message) => {
      const { sender, date, text } = describeMessage(getGlobal(), message);
      return `${sender}, ${formatDate(date)}\n${text}`;
    }).join('\n\n'),
    negative: 'Закрыть',
    neutral: 'Очистить',
  });
  if (button !== NEUTRAL) return;
  const question = 'Стереть сохранённые удалённые сообщения этого чата? Вернуть их не получится.';
  if (await askInDialog(question, 'Стереть')) clearChat(chatId);
}

function clearChat(chatId: string) {
  let global = getGlobal();
  global = clearKeptMessages(global, chatId);
  setGlobal(global);
}

export function hideSender({ senderId }: ApiMessage) {
  const user = senderId ? selectUser(getGlobal(), senderId) : undefined;
  if (!user) return;
  void editPerson(user.id, [user.firstName, user.lastName].filter(Boolean).join(' ') || user.id);
}

export async function editPerson(id: string, name: string) {
  const existing = hiding.people[id] as HiddenPerson | undefined;
  const current = existing || { inGroups: true, dialog: false };
  const { button, values = {} } = await showPluginDialog({
    title: name,
    message: 'Человек об этом не узнает: он скрывается только у тебя.',
    fields: [
      { kind: 'check', id: 1, label: 'Скрывать в группах', value: current.inGroups },
      { kind: 'check', id: 2, label: 'Скрывать диалог', value: current.dialog },
    ],
    neutral: existing ? 'Убрать' : undefined,
    negative: 'Отмена',
    positive: 'Готово',
  });
  if (button !== POSITIVE && button !== NEUTRAL) return;

  const inGroups = Boolean(values[1] ?? current.inGroups);
  const dialog = Boolean(values[2] ?? current.dialog);
  const people = { ...hiding.people };
  if (button === NEUTRAL || (!inGroups && !dialog)) delete people[id];
  else people[id] = { name, inGroups, dialog };
  setHiding({ ...hiding, people });
}

export async function editFilter(index?: number) {
  const oldPattern = index === undefined ? '' : hiding.filters[index];
  const { button, values = {} } = await showPluginDialog({
    title: oldPattern ? 'Фильтр' : 'Новый фильтр',
    message: 'Слово или регулярное выражение, большие и маленькие буквы не различаются. Например: казино|ставк',
    fields: [{
      kind: 'input', id: 1, value: oldPattern, hint: 'Шаблон',
    }],
    neutral: oldPattern ? 'Удалить' : undefined,
    negative: 'Отмена',
    positive: 'Сохранить',
  });
  const others = hiding.filters.filter((pattern) => pattern !== oldPattern);
  if (button === NEUTRAL) {
    setHiding({ ...hiding, filters: others });
    return;
  }
  const pattern = String(values[1] ?? oldPattern).trim();
  if (button !== POSITIVE || !pattern) return;

  const error = getPatternError(pattern);
  if (error) {
    getActions().showNotification({ message: error });
    return;
  }
  setHiding({ ...hiding, filters: Array.from(new Set([...others, pattern])) });
}

function getPatternError(pattern: string) {
  try {
    return new RegExp(pattern, 'iu').test('')
      ? 'Такой шаблон подходит ко всему и скрыл бы все сообщения' : undefined;
  } catch {
    return 'Ошибка в шаблоне';
  }
}
