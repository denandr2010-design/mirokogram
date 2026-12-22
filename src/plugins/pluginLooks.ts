import { getActions } from '../global';

import { buildAccentRule } from './accent';

// JS plugins can't touch the page, so they hand over what to paint: colors, icons and a style sheet. The look outlives
// the page, so that it doesn't flash while plugins are starting.

export type PluginLook = {
  colors: PluginColors;
  darkColors: PluginColors;
  lightColors: PluginColors;
  icons: Record<string, string>;
  css: string;
  /** The user has seen the look and left it */
  isAccepted?: boolean;
};

type PluginColors = Partial<Record<PluginColorKey, string>>;
type PluginColorKey = 'accent' | 'background' | 'secondaryBackground' | 'text' | 'secondaryText' | 'bubble'
  | 'bubbleText' | 'ownBubble' | 'ownBubbleText';

const STORAGE_KEY = 'mirokogram-plugin-looks';
const MAX_CSS_LENGTH = 100000;
const MAX_ICONS = 450;
const MAX_ICON_LENGTH = 8000;
const MAX_TOTAL_LENGTH = 400000;
const CONFIRM_DELAY = 1200;
const CONFIRM_TIME = 20;
const ROOT = 'body, #MiddleColumn, #MiddleColumn .Composer';
const OWN_CONTENT = '.Message.own:not(.custom-shape) > .message-content-wrapper > .message-content';

const COLOR_VARIABLES: Partial<Record<PluginColorKey, string[]>> = {
  background: ['--color-background', '--color-island', '--color-background-compact-menu'],
  secondaryBackground: ['--color-background-secondary', '--color-background-sidebar', '--theme-background-color'],
  text: ['--color-text'],
  secondaryText: [
    '--color-text-secondary', '--color-icon-secondary', '--color-text-meta', '--color-text-secondary-apple',
  ],
  bubble: ['--message-incoming-background'],
  bubbleText: ['--message-incoming-text'],
  ownBubble: ['--message-outgoing-background', '--color-background-own'],
  ownBubbleText: ['--message-outgoing-text', '--color-text-own'],
};
const COLOR_KEYS = ['accent', ...Object.keys(COLOR_VARIABLES)] as PluginColorKey[];

type LookDialog = (question: string, seconds: number) => Promise<boolean>;
type LookRejection = (pluginId: string) => void;

let looks: Record<string, PluginLook> = readLooks();
let styleElement: HTMLStyleElement | undefined;
let askToKeep: LookDialog | undefined;
let onReject: LookRejection | undefined;

function readLooks() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Record<string, PluginLook>;
  } catch {
    return {};
  }
}

export function initPluginLooks(newAskToKeep: LookDialog, newOnReject: LookRejection) {
  askToKeep = newAskToKeep;
  onReject = newOnReject;
  // Has to stay above the user's own settings, which are applied later
  styleElement = document.createElement('style');
  document.head.appendChild(styleElement);
  // Nobody has answered before the site was closed: perhaps nothing could be seen
  const accepted = Object.entries(looks).filter(([, { isAccepted }]) => isAccepted);
  applyLooks(Object.fromEntries(accepted));
}

export async function setPluginLook(pluginId: string, pluginName: string, raw: AnyLiteral) {
  const previous = looks[pluginId];
  const look = readLook(raw);
  const isEmpty = !look.css && [look.colors, look.darkColors, look.lightColors, look.icons]
    .every((part) => !Object.keys(part).length);
  if (isEmpty) {
    removePluginLook(pluginId);
    return true;
  }

  look.isAccepted = previous?.isAccepted;
  const newLooks = { ...looks, [pluginId]: look };
  if (JSON.stringify(newLooks).length > MAX_TOTAL_LENGTH) throw new Error('Оформление слишком большое');
  if (JSON.stringify(previous) === JSON.stringify(look)) return true;
  applyLooks(newLooks);
  if (previous) return true;

  // A look can make the app unusable, so it goes away by itself when nobody could press the button
  await new Promise((resolve) => {
    setTimeout(resolve, CONFIRM_DELAY);
  });
  const isKept = await askToKeep?.(
    `«${pluginName}» меняет вид приложения. Если не ответить, через ${CONFIRM_TIME} секунд всё вернётся как было.`,
    CONFIRM_TIME,
  );
  const current = looks[pluginId];
  if (!current) return false;
  if (isKept) {
    applyLooks({ ...looks, [pluginId]: { ...current, isAccepted: true } });
    return true;
  }
  removePluginLook(pluginId);
  onReject?.(pluginId);
  getActions().showNotification({ message: `Вид прежний, «${pluginName}» выключен` });
  return false;
}

export function removePluginLook(pluginId: string) {
  if (!looks[pluginId]) return;
  const { [pluginId]: removed, ...rest } = looks;
  applyLooks(rest);
}

function applyLooks(newLooks: Record<string, PluginLook>) {
  looks = newLooks;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(looks));
  } catch {
    // The plugin sets its look again on the next start
  }
  if (styleElement) styleElement.textContent = Object.values(looks).map(buildLookStyles).join('\n');
}

function readLook(raw: AnyLiteral): PluginLook {
  return {
    colors: readColors(raw.colors),
    darkColors: readColors(raw.darkColors),
    lightColors: readColors(raw.lightColors),
    icons: readIcons(raw.icons),
    css: readCss(raw.css),
  };
}

function readColors(raw: unknown) {
  if (!raw || typeof raw !== 'object') return {};
  return Object.fromEntries(Object.entries(raw).map(([key, value]) => {
    if (!COLOR_KEYS.includes(key as PluginColorKey)) throw new Error(`Нет такого цвета: ${key}`);
    if (typeof value !== 'string' || !/^[#a-z][^;{}]*$/i.test(value) || /url|var/i.test(value)
      || !CSS.supports('color', value)) {
      throw new Error(`Это не цвет: ${key}: ${String(value)}`);
    }
    return [key, value];
  }));
}

function readIcons(raw: unknown) {
  if (!raw || typeof raw !== 'object') return {};
  const entries = Object.entries(raw);
  if (entries.length > MAX_ICONS) throw new Error(`Иконок больше ${MAX_ICONS}`);
  return Object.fromEntries(entries.map(([name, value]) => {
    if (!/^[a-z0-9-]+$/.test(name) || typeof value !== 'string' || value.length > MAX_ICON_LENGTH) {
      throw new Error(`Не подходит иконка ${name}`);
    }
    const svg = new DOMParser().parseFromString(value, 'image/svg+xml').documentElement;
    if (svg.tagName !== 'svg' || !svg.hasAttribute('viewBox')) {
      throw new Error(`Иконка ${name}: нужен код SVG с viewBox`);
    }
    return [name, value];
  }));
}

// A style sheet can send out what is on the page by loading pictures from other sites, so it gets no addresses at all
function readCss(raw: unknown) {
  if (raw === undefined || raw === '') return '';
  if (typeof raw !== 'string') throw new Error('css: нужна строка');
  if (raw.length > MAX_CSS_LENGTH) throw new Error(`css длиннее ${MAX_CSS_LENGTH} символов`);
  // Checked with comments too: a comment mark inside a string would hide what follows it
  const plain = decodeEscapes(`${raw}\n${raw.replace(/\/\*[\s\S]*?(\*\/|$)/g, '')}`).toLowerCase();
  if (/@import|@namespace|image-set|[^a-z-]image\(|src\(|<\/style/.test(plain)) {
    throw new Error('css: нельзя @import, image-set, image() и src()');
  }
  const addresses = plain.match(/url\(\s*["']?.{0,5}/g) || [];
  if (addresses.some((address) => !/^url\(\s*["']?(data:|#)/.test(address))) {
    throw new Error('css: в url() можно только data:');
  }
  // An unclosed block would swallow the looks of other plugins
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(raw);
  return Array.from(sheet.cssRules).map(({ cssText }) => cssText).join('\n');
}

function decodeEscapes(css: string) {
  return css.replace(/\\([0-9a-f]{1,6})\s?/gi, (_, code: string) => {
    const point = parseInt(code, 16);
    return point && point <= 0x10ffff ? String.fromCodePoint(point) : '';
  }).replace(/\\(.)/g, '$1');
}

function buildLookStyles({
  colors, darkColors, lightColors, icons, css,
}: PluginLook) {
  return [
    buildColorStyles(colors, ''),
    buildColorStyles(darkColors, 'html.theme-dark '),
    buildColorStyles(lightColors, 'html.theme-light '),
    ...Object.entries(icons).map(([name, svg]) => {
      const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
      return `i.icon.icon-${name}::before { content: ""; display: block; width: 1em; height: 1em;
        background: currentColor; -webkit-mask: ${url} center / contain no-repeat;
        mask: ${url} center / contain no-repeat; }`;
    }),
    css,
  ].join('\n');
}

function buildColorStyles(colors: PluginColors, prefix: string) {
  const rules: string[] = [];
  const variables = COLOR_KEYS.flatMap((key) => (
    colors[key] ? (COLOR_VARIABLES[key] || []).map((name) => `${name}: ${colors[key]} !important;`) : []
  ));
  const getSelector = (selector: string) => selector.split(', ').map((part) => prefix + part).join(', ');
  if (variables.length) rules.push(`${getSelector(ROOT)} { ${variables.join(' ')} }`);
  // The theme of a chat sets its colors closer to the messages
  const incoming = [
    colors.bubble && `--message-incoming-background: ${colors.bubble} !important;`,
    colors.bubbleText && `--message-incoming-text: ${colors.bubbleText} !important;`,
  ].filter(Boolean);
  const outgoing = [
    colors.ownBubble && `--message-outgoing-background: ${colors.ownBubble} !important;`,
    colors.ownBubbleText && `--message-outgoing-text: ${colors.ownBubbleText} !important;`,
  ].filter(Boolean);
  if (incoming.length || outgoing.length) {
    rules.push(`${prefix}.Message { ${[...incoming, ...outgoing].join(' ')} }`);
  }
  if (colors.accent) rules.push(buildAccentRule(colors.accent, prefix));
  if (colors.ownBubble) {
    // A gradient of the chat theme is drawn on a canvas under see-through bubbles
    rules.push(`${prefix}${OWN_CONTENT} { --background-color: ${colors.ownBubble};
      background-color: ${colors.ownBubble}; }`);
  }
  return rules.join('\n');
}
