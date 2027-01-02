import { createCallbackManager } from '../util/callbacks';
import { showPluginDialog } from './pluginHost';

// Chats where reading or typing is shown or hidden whatever the ghost mode says

export type GhostAction = 'read' | 'typing';
type Choice = 'always' | 'never';
export type GhostException = { name: string } & Partial<Record<GhostAction, Choice>>;

const STORAGE_KEY = 'mirokogram-ghost-exceptions';
const CHOICES: (Choice | undefined)[] = [undefined, 'always', 'never'];
const TITLES: Record<GhostAction, string> = { read: 'Чтение', typing: 'Набор текста' };
const LABELS: Record<GhostAction, string[]> = {
  read: ['Как в настройках призрака', 'Всегда читать', 'Никогда не читать'],
  typing: ['Как в настройках призрака', 'Всегда показывать «печатает»', 'Никогда не показывать «печатает»'],
};
const ACTIONS: GhostAction[] = ['read', 'typing'];

const listeners = createCallbackManager();
let exceptions: Record<string, GhostException> = readExceptions();

function readExceptions() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Record<string, GhostException>;
  } catch {
    return {};
  }
}

export function getGhostExceptions() {
  return exceptions;
}

export function subscribeToGhostExceptions(listener: NoneToVoidFunction) {
  return listeners.addCallback(listener);
}

/** Tells whether the action is hidden in the chat, or nothing when the chat is as all others */
export function getIsHiddenByException(chatId: string, action: GhostAction) {
  const choice = exceptions[chatId]?.[action];
  return choice && choice === 'never';
}

export function describeException(exception: GhostException) {
  return ACTIONS.filter((action) => exception[action])
    .map((action) => LABELS[action][CHOICES.indexOf(exception[action])]).join(', ');
}

export async function editGhostException(chatId: string, name: string) {
  const current = exceptions[chatId] as GhostException | undefined;
  const { item: actionIndex } = await showPluginDialog({
    title: 'Призрак в этом чате',
    message: name,
    items: ACTIONS.map((action) => (
      `${TITLES[action]}: ${LABELS[action][CHOICES.indexOf(current?.[action])].toLowerCase()}`
    )),
    negative: 'Закрыть',
  });
  if (actionIndex === undefined) return;

  const action = ACTIONS[actionIndex];
  const { item: choiceIndex } = await showPluginDialog({
    title: TITLES[action],
    message: name,
    items: LABELS[action],
    selectedItem: CHOICES.indexOf(current?.[action]),
    negative: 'Отмена',
  });
  if (choiceIndex === undefined) return;

  setException(chatId, { ...current, name, [action]: CHOICES[choiceIndex] });
}

function setException(chatId: string, exception: GhostException) {
  const { [chatId]: previous, ...rest } = exceptions;
  exceptions = ACTIONS.some((action) => exception[action]) ? { ...rest, [chatId]: exception } : rest;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(exceptions));
  } catch {
    // They work until the page is closed
  }
  listeners.runCallbacks();
}
