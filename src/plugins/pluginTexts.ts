import type { LangKey } from '../types/language';

// Labels of the app that plugins have replaced. They outlive the page, so that the usual ones don't flash at the start

type Texts = Partial<Record<LangKey, string>>;

const STORAGE_KEY = 'mirokogram-plugin-texts';
const MAX_TEXTS = 1000;
const MAX_TEXT_LENGTH = 500;

let textsByPlugin: Record<string, Texts> = readTexts();
let texts: Texts = Object.assign({}, ...Object.values(textsByPlugin));

function readTexts() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Record<string, Texts>;
  } catch {
    return {};
  }
}

export function getPluginText(key: LangKey) {
  return texts[key];
}

export function setPluginTexts(pluginId: string, raw: AnyLiteral) {
  const entries = Object.entries(raw);
  if (entries.length > MAX_TEXTS) throw new Error(`Надписей больше ${MAX_TEXTS}`);
  entries.forEach(([key, value]) => {
    if (!/^[A-Z]\w*$/i.test(key) || typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) {
      throw new Error(`Не подходит надпись ${key}`);
    }
  });
  applyTexts({ ...textsByPlugin, [pluginId]: Object.fromEntries(entries) });
}

export function removePluginTexts(pluginId: string) {
  if (!textsByPlugin[pluginId]) return false;
  const { [pluginId]: removed, ...rest } = textsByPlugin;
  applyTexts(rest);
  return true;
}

function applyTexts(newTexts: Record<string, Texts>) {
  textsByPlugin = newTexts;
  texts = Object.assign({}, ...Object.values(textsByPlugin));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(textsByPlugin));
  } catch {
    // The plugin sets them again on the next start
  }
}
