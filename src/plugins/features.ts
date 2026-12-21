import { IS_IOS } from '../util/browser/windowEnvironment';
import { initIosViewport } from './iosViewport';

// Optional extras in the spirit of exteraGram and other mods. They live in this browser and are off by default,
// except for the iPhone look on iPhones.

export type FeatureValue = boolean | number | string;

type FeatureBase = {
  key: string;
  title: string;
  description?: string;
};

export type Feature = FeatureBase & (
  { type: 'switch' }
  | { type: 'select'; options: [value: string, label: string][] }
  | { type: 'slider'; min: number; max: number; step: number; defaultValue: number; unit: string }
  | { type: 'text'; placeholder: string }
);

export type FeatureSection = {
  title: string;
  features: Feature[];
};

export const FEATURE_SECTIONS: FeatureSection[] = [{
  title: 'Оформление',
  features: [
    {
      key: 'iosUi',
      type: 'switch',
      title: 'Интерфейс как на iPhone',
      description: 'Нижняя панель, стеклянные кнопки и карточки. На узком экране',
    },
    {
      key: 'amoled', type: 'switch', title: 'Чёрная тема AMOLED', description: 'Чистый чёрный фон в тёмной теме',
    },
    {
      key: 'accent',
      type: 'select',
      title: 'Цвет акцента',
      options: [
        ['', 'Как в теме'], ['#ff9500', 'Оранжевый'], ['#ff3b30', 'Красный'], ['#ff2d78', 'Розовый'],
        ['#af52de', 'Фиолетовый'], ['#5856d6', 'Индиго'], ['#007aff', 'Синий'], ['#00b8d4', 'Бирюзовый'],
        ['#34c759', 'Зелёный'], ['#c9a227', 'Золотой'],
      ],
    },
    {
      key: 'font',
      type: 'select',
      title: 'Шрифт',
      options: [
        ['', 'Обычный'], ['ui-rounded, "Nunito"', 'Круглый'], ['ui-serif, Georgia', 'С засечками'],
        ['ui-monospace, Menlo', 'Моноширинный'], ['"Avenir Next", "Segoe UI"', 'Avenir'],
        ['"Comic Sans MS", "Chalkboard SE"', 'Рукописный'],
      ],
    },
    {
      key: 'avatarRadius',
      type: 'slider',
      title: 'Скругление аватарок',
      min: 0,
      max: 50,
      step: 1,
      defaultValue: 50,
      unit: '%',
    },
    {
      key: 'bubbleRadius',
      type: 'slider',
      title: 'Скругление сообщений',
      min: 0,
      max: 24,
      step: 1,
      defaultValue: 15,
      unit: 'px',
    },
    { key: 'noTails', type: 'switch', title: 'Убрать хвостики у сообщений' },
    { key: 'wideMessages', type: 'switch', title: 'Широкие сообщения' },
    { key: 'plainWallpaper', type: 'switch', title: 'Однотонный фон чата' },
    { key: 'snow', type: 'switch', title: 'Снег', description: 'Падает поверх приложения и не мешает нажимать' },
    {
      key: 'customCss', type: 'text', title: 'Свой CSS', placeholder: '.Message { opacity: 0.9 }',
    },
  ],
}, {
  title: 'Список чатов',
  features: [
    { key: 'hideStories', type: 'switch', title: 'Скрыть истории' },
    { key: 'hideFolders', type: 'switch', title: 'Скрыть вкладки папок' },
    { key: 'hideFab', type: 'switch', title: 'Скрыть кнопку нового сообщения' },
    { key: 'hidePreview', type: 'switch', title: 'Скрыть текст последнего сообщения' },
    { key: 'hideMutedBadges', type: 'switch', title: 'Скрыть счётчики чатов без звука' },
    { key: 'hideEmojiStatus', type: 'switch', title: 'Скрыть эмодзи-статусы и звёзды Premium' },
  ],
}, {
  title: 'Чаты',
  features: [
    {
      key: 'keepDeleted',
      type: 'switch',
      title: 'Сохранять удалённые сообщения',
      description: 'Останутся в чате с пометкой, если пришли при открытом сайте. Кроме исчезающих',
    },
    {
      key: 'doubleTap',
      type: 'select',
      title: 'Двойное нажатие на сообщение',
      options: [
        ['', 'Реакция'], ['reply', 'Ответить'], ['copy', 'Скопировать текст'], ['save', 'В Избранное'],
        ['repeat', 'Повторить'], ['none', 'Ничего'],
      ],
    },
    { key: 'seconds', type: 'switch', title: 'Время с секундами' },
    { key: 'showMessageId', type: 'switch', title: 'ID рядом со временем' },
    {
      key: 'exactNumbers', type: 'switch', title: 'Точные числа', description: '12 345 вместо 12.3K',
    },
    { key: 'noSwipeReply', type: 'switch', title: 'Отключить свайп для ответа' },
    { key: 'hideGroupAvatars', type: 'switch', title: 'Скрыть аватарки в группах' },
    { key: 'hideReactions', type: 'switch', title: 'Скрыть реакции' },
    { key: 'hideShareButton', type: 'switch', title: 'Скрыть кнопку пересылки у постов' },
    { key: 'hideComments', type: 'switch', title: 'Скрыть кнопку комментариев' },
    { key: 'hideBotButton', type: 'switch', title: 'Скрыть кнопку меню ботов' },
    {
      key: 'hiddenWords',
      type: 'text',
      title: 'Размывать сообщения со словами',
      placeholder: 'ставки, казино, розыгрыш',
    },
  ],
}, {
  title: 'Меню сообщения',
  features: [
    { key: 'menuSave', type: 'switch', title: 'В Избранное' },
    { key: 'menuRepeat', type: 'switch', title: 'Повторить', description: 'Отправляет тот же текст ещё раз' },
    { key: 'menuCopyId', type: 'switch', title: 'Скопировать ID сообщения' },
    { key: 'menuCopySender', type: 'switch', title: 'Скопировать ID отправителя' },
    { key: 'menuSpeak', type: 'switch', title: 'Прочитать вслух' },
    { key: 'menuStats', type: 'switch', title: 'Посчитать слова и символы' },
    { key: 'menuDetails', type: 'switch', title: 'Подробности', description: 'Даты, просмотры, данные вложения' },
  ],
}, {
  title: 'Отправка',
  features: [
    {
      key: 'textStyle',
      type: 'select',
      title: 'Стиль текста по умолчанию',
      options: [
        ['', 'Обычный'], ['MessageEntityBold', 'Жирный'], ['MessageEntityItalic', 'Курсив'],
        ['MessageEntityCode', 'Моноширинный'], ['MessageEntityStrike', 'Зачёркнутый'],
        ['MessageEntityUnderline', 'Подчёркнутый'], ['MessageEntitySpoiler', 'Спойлер'],
        ['MessageEntityBlockquote', 'Цитата'],
      ],
    },
    { key: 'capitalize', type: 'switch', title: 'Начинать с большой буквы' },
    { key: 'noFinalDot', type: 'switch', title: 'Убирать точку в конце' },
    {
      key: 'replacements',
      type: 'text',
      title: 'Автозамены',
      description: 'По одной в строке',
      placeholder: 'спс = спасибо\nкст = кстати',
    },
    { key: 'signature', type: 'text', title: 'Подпись к сообщениям', placeholder: 'Добавляется в конец' },
    { key: 'noLinkPreview', type: 'switch', title: 'Без предпросмотра ссылок' },
    { key: 'confirmVoice', type: 'switch', title: 'Спрашивать перед записью голосового' },
    { key: 'confirmStickers', type: 'switch', title: 'Спрашивать перед отправкой стикера и GIF' },
  ],
}, {
  title: 'Экран и приватность',
  features: [
    {
      key: 'streamer',
      type: 'switch',
      title: 'Режим стримера',
      description: 'Размывает имена, аватарки и сообщения, пока не нажмёшь',
    },
    { key: 'hidePhone', type: 'switch', title: 'Скрыть номера телефонов' },
    { key: 'showIds', type: 'switch', title: 'ID в профиле', description: 'Нажми на него, чтобы скопировать' },
    {
      key: 'directLinks',
      type: 'switch',
      title: 'Открывать ссылки без вопроса',
      description: 'Пропадёт окно, где виден настоящий адрес ссылки',
    },
    { key: 'keepAwake', type: 'switch', title: 'Не гасить экран' },
  ],
}];

const STORAGE_KEY = 'tt-features';
const BODY_CLASS_PREFIX = 'mg-';
const DEFAULT_VALUES: Record<string, FeatureValue> = { iosUi: IS_IOS };

let values: Record<string, FeatureValue> = readValues();
const listeners = new Set<NoneToVoidFunction>();
let hiddenWords: string[] = [];
let styleElement: HTMLStyleElement | undefined;
let wakeLock: { release: () => Promise<void> } | undefined;

function readValues(): Record<string, FeatureValue> {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getIsFeatureOn(key: string) {
  return (values[key] ?? DEFAULT_VALUES[key]) === true;
}

export function getFeatureText(key: string) {
  const value = values[key];
  return typeof value === 'string' ? value : '';
}

export function getFeatureNumber(key: string, defaultValue: number) {
  const value = values[key];
  return typeof value === 'number' ? value : defaultValue;
}

export function getAllFeatures() {
  return FEATURE_SECTIONS.flatMap(({ features }) => features);
}

export function setFeature(key: string, value: FeatureValue) {
  applyValues({ ...values, [key]: value });
}

export function resetFeatures() {
  applyValues({});
}

export function exportFeatures() {
  return JSON.stringify(values);
}

export function importFeatures(json: string) {
  const parsed = JSON.parse(json) as Record<string, unknown>;
  const imported: Record<string, FeatureValue> = {};
  getAllFeatures().forEach(({ key, type }) => {
    const value = parsed[key];
    const expected = type === 'switch' ? 'boolean' : type === 'slider' ? 'number' : 'string';
    if (typeof value === expected) imported[key] = value as FeatureValue;
  });
  applyValues(imported);
}

export function subscribeToFeatures(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function applyValues(newValues: Record<string, FeatureValue>) {
  values = newValues;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(values));
  } catch {
    // Storage is unavailable: settings stay until reload
  }
  applyFeatures();
  listeners.forEach((listener) => listener());
}

export function initFeatures() {
  initIosViewport();
  applyFeatures();
  document.addEventListener('visibilitychange', updateWakeLock);
}

function applyFeatures() {
  hiddenWords = getFeatureText('hiddenWords').toLowerCase().split(/[,\n]/).map((word) => word.trim()).filter(Boolean);

  getAllFeatures().forEach(({ key, type }) => {
    if (type !== 'switch') return;
    document.body.classList.toggle(`${BODY_CLASS_PREFIX}${key}`, getIsFeatureOn(key));
  });

  if (!styleElement) {
    styleElement = document.createElement('style');
    document.head.appendChild(styleElement);
  }
  styleElement.textContent = buildStyles();
  updateWakeLock();
}

function buildStyles() {
  const rules: string[] = [];
  const accent = getFeatureText('accent');
  const font = getFeatureText('font');
  const avatarRadius = getFeatureNumber('avatarRadius', 50);
  const bubbleRadius = getFeatureNumber('bubbleRadius', -1);

  // Imported settings are text from outside, so only known values reach the page styles
  if (getIsKnownOption('accent', accent)) {
    rules.push(`body, #MiddleColumn .Composer, .Message:not(.own) {
      --color-primary: ${accent} !important;
      --color-primary-shade: color-mix(in srgb, ${accent} 92%, black);
      --color-primary-shade-darker: color-mix(in srgb, ${accent} 84%, black);
      --color-primary-opacity: color-mix(in srgb, ${accent} 50%, transparent);
      --color-links: ${accent};
      --color-chat-active: ${accent};
    }`);
  }
  if (getIsKnownOption('font', font)) {
    rules.push(`body { --font-family: ${font}, system-ui, sans-serif; font-family: var(--font-family); }`);
  }
  if (avatarRadius !== 50) rules.push(`.Avatar { --radius: ${avatarRadius}% !important; }`);
  if (bubbleRadius >= 0) {
    rules.push(`.Message { --border-radius-messages: ${bubbleRadius}px;
      --border-radius-messages-small: ${Math.min(bubbleRadius, 6)}px; }`);
  }
  rules.push(getFeatureText('customCss'));
  return rules.join('\n');
}

function getIsKnownOption(key: string, value: string) {
  const feature = getAllFeatures().find((current) => current.key === key);
  return Boolean(value) && feature?.type === 'select' && feature.options.some(([option]) => option === value);
}

async function updateWakeLock() {
  const isNeeded = getIsFeatureOn('keepAwake') && !document.hidden;
  try {
    if (isNeeded && !wakeLock) {
      wakeLock = await navigator.wakeLock?.request('screen');
    } else if (!isNeeded && wakeLock) {
      const previous = wakeLock;
      wakeLock = undefined;
      await previous.release();
    }
  } catch {
    wakeLock = undefined;
  }
}

export function getIsHiddenByWords(text?: string) {
  if (!hiddenWords.length || !text) return false;
  const lowerText = text.toLowerCase();
  return hiddenWords.some((word) => lowerText.includes(word));
}

export function transformOutgoingText(text: string) {
  // Bot commands, plugin commands and code have to reach the chat unchanged
  if (/^[./]\S/.test(text) || text.includes('```')) return text;

  // Links are kept as they are: odd parts are the captured links
  let result = text.split(/(https?:\/\/\S+)/i)
    .map((part, index) => (index % 2 ? part : applyReplacements(part))).join('');
  if (getIsFeatureOn('capitalize') && !/^https?:/i.test(result)) {
    result = result.charAt(0).toUpperCase() + result.slice(1);
  }
  if (getIsFeatureOn('noFinalDot')) result = result.replace(/([^.])\.$/, '$1');

  const signature = getFeatureText('signature').trim();
  return signature && !result.endsWith(signature) ? `${result}\n${signature}` : result;
}

function applyReplacements(text: string) {
  return getFeatureText('replacements').split('\n').reduce((result, line) => {
    const [from, ...rest] = line.split('=');
    const to = rest.join('=').trim();
    const word = from.trim();
    if (!word || !to) return result;
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return result.replace(
      new RegExp(`(^|[^\\p{L}\\d_])${escaped}(?![\\p{L}\\d_])`, 'giu'), (_, before: string) => `${before}${to}`,
    );
  }, text);
}
