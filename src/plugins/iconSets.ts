import iconsUrl from '../styles/icons.woff2';
import { ICON_SET_FONTS } from './iconSetFonts';

// Another set is a font with the same codes: declared later under the same name, it takes over the icons that it has,
// and the original one goes on drawing the rest

export const ICON_SET_OPTIONS: [value: string, label: string][] = [
  ['', 'Как в Telegram'], ['thin', 'Тонкие'], ['bold', 'Жирные'], ['solid', 'Залитые'], ['round', 'Строгие'],
  ['pixel', 'Пиксели'],
];

const SAMPLE_FAMILY_PREFIX = 'mg-icons-';

let styleElement: HTMLStyleElement | undefined;
let sampleElement: HTMLStyleElement | undefined;

function buildFontFace(family: string, url: string, range?: string) {
  return `@font-face { font-family: "${family}"; font-display: block; src: url("${url}") format("woff2");
    ${range ? `unicode-range: ${range};` : ''} }`;
}

export function applyIconSet(key: string) {
  const font = Object.hasOwn(ICON_SET_FONTS, key) ? ICON_SET_FONTS[key] : undefined;
  const css = font ? buildFontFace('icons', font.url, font.range) : '';
  if (!styleElement && !css) return;
  if (!styleElement) {
    styleElement = document.createElement('style');
    document.head.appendChild(styleElement);
  }
  if (styleElement.textContent !== css) styleElement.textContent = css;
}

export function getIconSampleFamily(key: string) {
  return `"${SAMPLE_FAMILY_PREFIX}${key || 'original'}", "${SAMPLE_FAMILY_PREFIX}original"`;
}

// The other sets are downloaded only for the screen where they are chosen
export function loadIconSamples() {
  if (sampleElement) return;
  sampleElement = document.createElement('style');
  sampleElement.textContent = [
    buildFontFace(`${SAMPLE_FAMILY_PREFIX}original`, iconsUrl),
    ...Object.entries(ICON_SET_FONTS).map(([key, { url, range }]) => (
      buildFontFace(`${SAMPLE_FAMILY_PREFIX}${key}`, url, range)
    )),
  ].join('\n');
  document.head.appendChild(sampleElement);
}
