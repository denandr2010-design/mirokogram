import type { ApiMessage } from '../api/types';

import { SERVICE_NOTIFICATIONS_USER_ID } from '../config';
import { isUserId } from '../util/entities/ids';

// JS plugins tell in advance what to hide and how to mark: there is no time to ask them about every drawn message.
// The rules outlive the page, so that hidden messages don't flash while plugins are starting.

export type PluginRules = {
  /** Regular expressions for incoming texts */
  patterns: string[];
  hiddenInGroups: string[];
  hiddenDialogs: string[];
  isSilent?: boolean;
  deletedMark?: string;
  isDeletedMarkRed?: boolean;
  isDeletedOpaque?: boolean;
};

const STORAGE_KEY = 'mirokogram-plugin-rules';
const MAX_ITEMS = 500;
const MAX_PATTERN_LENGTH = 300;
const MAX_TEXT_LENGTH = 2000;
const MAX_MARK_LENGTH = 24;
// An expression this slow would freeze the chat
const MAX_MATCH_TIME = 60;

const listeners = new Set<NoneToVoidFunction>();
const matches = new Map<string, { text: string; isMatched: boolean }>();
let rulesByPlugin: Record<string, PluginRules> = readRules();
let regexes: RegExp[] = [];
let hiddenInGroups = new Set<string>();
let hiddenDialogs = new Set<string>();

buildRules();

function readRules() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Record<string, PluginRules>;
  } catch {
    return {};
  }
}

function buildRules() {
  const all = Object.values(rulesByPlugin);
  matches.clear();
  regexes = all.flatMap(({ patterns }) => patterns).map((pattern) => {
    try {
      return new RegExp(pattern, 'iu');
    } catch {
      return undefined;
    }
  }).filter(Boolean);
  hiddenInGroups = new Set(all.flatMap((rules) => rules.hiddenInGroups));
  hiddenDialogs = new Set(all.flatMap((rules) => rules.hiddenDialogs));
}

function applyRules(newRules: Record<string, PluginRules>) {
  rulesByPlugin = newRules;
  buildRules();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rulesByPlugin));
  } catch {
    // The plugin sets its rules again on the next start
  }
  listeners.forEach((listener) => listener());
}

function readStrings(value: unknown, maxLength: number) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && Boolean(item) && item.length <= maxLength)
      .slice(0, MAX_ITEMS)
    : [];
}

export function setPluginRules(pluginId: string, raw: AnyLiteral) {
  // Login codes and warnings about the account come from there
  const readUsers = (value: unknown) => readStrings(value, 32).filter((id) => id !== SERVICE_NOTIFICATIONS_USER_ID);
  const rules: PluginRules = {
    patterns: readStrings(raw.patterns, MAX_PATTERN_LENGTH),
    hiddenInGroups: readUsers(raw.hiddenInGroups),
    hiddenDialogs: readUsers(raw.hiddenDialogs),
    isSilent: raw.isSilent === true,
    deletedMark: typeof raw.deletedMark === 'string' ? raw.deletedMark.slice(0, MAX_MARK_LENGTH) : undefined,
    isDeletedMarkRed: raw.isDeletedMarkRed === true,
    isDeletedOpaque: raw.isDeletedOpaque === true,
  };
  if (JSON.stringify(rules) === JSON.stringify(rulesByPlugin[pluginId])) return;
  applyRules({ ...rulesByPlugin, [pluginId]: rules });
}

export function removePluginRules(pluginId: string) {
  if (!rulesByPlugin[pluginId]) return;
  const { [pluginId]: removed, ...rest } = rulesByPlugin;
  applyRules(rest);
}

export function subscribeToPluginRules(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getIsTextMatched(message: ApiMessage) {
  const text = message.content.text?.text;
  if (!text || !regexes.length) return false;

  const key = `${message.chatId}_${message.id}`;
  const known = matches.get(key);
  if (known?.text === text) return known.isMatched;

  const checkedText = text.slice(0, MAX_TEXT_LENGTH);
  let isMatched = false;
  regexes = regexes.filter((regex) => {
    if (isMatched) return true;
    const startedAt = performance.now();
    isMatched = regex.test(checkedText);
    return performance.now() - startedAt < MAX_MATCH_TIME;
  });
  matches.set(key, { text, isMatched });
  return isMatched;
}

export function getIsHiddenByPlugins(message: ApiMessage) {
  if (message.isOutgoing || message.chatId === SERVICE_NOTIFICATIONS_USER_ID) return false;
  if (message.senderId && !isUserId(message.chatId) && hiddenInGroups.has(message.senderId)) return true;
  return getIsTextMatched(message);
}

export function getIsDialogHidden(chatId: string) {
  return hiddenDialogs.has(chatId);
}

export function filterHiddenDialogs(chatIds: string[] | undefined) {
  if (!hiddenDialogs.size || !chatIds?.some(getIsDialogHidden)) return chatIds;
  return chatIds.filter((id) => !getIsDialogHidden(id));
}

export function getIsAlwaysSilent() {
  return Object.values(rulesByPlugin).some(({ isSilent }) => isSilent);
}

export function getDeletedStyle() {
  // The mark of a plugin wins over the one from the settings, which always come with an empty or own text
  const all = Object.values(rulesByPlugin).filter(({ deletedMark }) => deletedMark !== undefined);
  const rules = all.find(({ deletedMark }) => deletedMark) || all[0];
  return {
    mark: rules?.deletedMark || 'удалено',
    isRed: rules?.isDeletedMarkRed,
    isOpaque: rules?.isDeletedOpaque,
  };
}
