import {
  changeFeatures, EDITOR_KEYS, type Feature, type FeatureValue, getAllFeatures, getFeatureNumber, getFeatureText,
  getFeatureValue, getIsFeatureOn,
} from './features';

// Plugins change the settings of the mod themselves, and what was there before comes back with the plugin turned off

type Change = { before?: FeatureValue; after: FeatureValue };
type Changes = Record<string, Change>;

const STORAGE_KEY = 'mirokogram-plugin-features';
const MAX_TEXT_LENGTH = 20000;
// The key of the AI could be sent away through its address, styles have checks of their own in `pluginLooks.ts`, and the
// question about links protects from fake ones
const CLOSED_KEYS = new Set(['aiProvider', 'aiKey', 'aiModel', 'aiUrl', 'customCss', 'directLinks']);

let changesByPlugin: Record<string, Changes> = readChanges();

function readChanges() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Record<string, Changes>;
  } catch {
    return {};
  }
}

export function getPluginFeatures() {
  return Object.fromEntries([
    ...getAllFeatures().filter(({ key }) => !CLOSED_KEYS.has(key)).map((feature) => [feature.key, readValue(feature)]),
    ...EDITOR_KEYS.map((key) => [key, getFeatureText(key)]),
  ]) as Record<string, FeatureValue>;
}

function readValue(feature: Feature) {
  if (feature.type === 'switch') return getIsFeatureOn(feature.key);
  if (feature.type === 'slider') return getFeatureNumber(feature.key, feature.defaultValue);
  return getFeatureText(feature.key);
}

export function setPluginFeatures(pluginId: string, raw: AnyLiteral) {
  const newValues = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, checkValue(key, value)]));
  const changes = { ...changesByPlugin[pluginId] };
  Object.entries(newValues).forEach(([key, after]) => {
    const previous = changes[key];
    // What the user has changed after the plugin is what comes back
    const current = getFeatureValue(key);
    changes[key] = { before: previous && previous.after === current ? previous.before : current, after };
  });
  saveChanges({ ...changesByPlugin, [pluginId]: changes });
  changeFeatures(newValues);
}

export function removePluginFeatures(pluginId: string) {
  const { [pluginId]: removed, ...rest } = changesByPlugin;
  if (!removed) return;

  const restored: Record<string, FeatureValue | undefined> = {};
  Object.entries(removed).forEach(([key, { before, after }]) => {
    if (getFeatureValue(key) === after) {
      restored[key] = before;
      return;
    }
    // Another plugin has changed it later and would bring back the value of this one
    Object.values(rest).forEach((changes) => {
      if (changes[key]?.before === after) changes[key] = { ...changes[key], before };
    });
  });
  saveChanges(rest);
  changeFeatures(restored);
}

function checkValue(key: string, value: unknown): FeatureValue {
  const feature = getAllFeatures().find((current) => current.key === key);
  if (CLOSED_KEYS.has(key)) throw new Error(`Настройка ${key} закрыта для плагинов`);
  if (!feature && !EDITOR_KEYS.includes(key)) throw new Error(`Нет такой настройки: ${key}`);

  if (feature?.type === 'switch') {
    if (typeof value === 'boolean') return value;
  } else if (feature?.type === 'slider') {
    if (typeof value === 'number' && value >= feature.min && value <= feature.max) return value;
  } else if (typeof value === 'string' && value.length <= MAX_TEXT_LENGTH) {
    return value;
  }
  throw new Error(`Не подходит значение настройки ${key}`);
}

function saveChanges(newChanges: Record<string, Changes>) {
  changesByPlugin = newChanges;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(changesByPlugin));
  } catch {
    // Without a record the settings stay after the plugin
  }
}
