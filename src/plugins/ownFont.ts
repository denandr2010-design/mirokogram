import { MAIN_IDB_STORE } from '../util/browser/idb';
import { getFeatureText, OWN_FONT, OWN_FONTS, setFeature } from './features';

type StoredFont = { name: string; data: ArrayBuffer };

const STORE_KEY = 'mirokogram-font';
const NAMES_KEY = 'mirokogram-font-names';
const MAX_SIZE = 10 * 1024 * 1024;

const faces = new Map<string, FontFace>();
let names: Record<string, string> = {};

export function getOwnFonts(): [family: string, name: string][] {
  return OWN_FONTS.filter((family) => names[family]).map((family) => [family, names[family]]);
}

/** Only the chosen font is needed until the list of fonts is opened */
export async function loadOwnFont() {
  const chosen = getFeatureText('font');
  if (OWN_FONTS.includes(chosen)) await loadFont(chosen);
}

export async function loadOwnFonts() {
  names = await MAIN_IDB_STORE.get<typeof names>(NAMES_KEY).catch(() => undefined) || names;
  // There used to be one font, without a list
  if (!names[OWN_FONT]) await loadFont(OWN_FONT);
  await Promise.all(getOwnFonts().map(([family]) => loadFont(family)));
}

export async function addOwnFont(file: File) {
  if (file.size > MAX_SIZE) throw new Error('Файл шрифта больше 10 МБ');
  const family = OWN_FONTS.find((current) => !names[current]);
  if (!family) throw new Error(`Своих шрифтов может быть не больше ${OWN_FONTS.length}. Удали лишний`);

  const font = { name: file.name.replace(/\.\w+$/, ''), data: await file.arrayBuffer() };
  try {
    await applyFont(family, font);
  } catch (err) {
    throw new Error('Это не шрифт. Подойдут файлы TTF, OTF и WOFF2', { cause: err });
  }
  await MAIN_IDB_STORE.setMany([[getStoreKey(family), font], [NAMES_KEY, names]]);
  setFeature('font', family);
}

export async function removeOwnFont(family: string) {
  const face = faces.get(family);
  if (face) document.fonts.delete(face);
  faces.delete(family);
  delete names[family];
  await MAIN_IDB_STORE.set(NAMES_KEY, names);
  await MAIN_IDB_STORE.del(getStoreKey(family));
  const chosen = getFeatureText('font');
  setFeature('font', chosen === family ? '' : chosen);
}

async function loadFont(family: string) {
  if (faces.has(family)) return;
  const stored = await MAIN_IDB_STORE.get<StoredFont>(getStoreKey(family)).catch(() => undefined);
  if (stored) await applyFont(family, stored).catch(() => undefined);
}

async function applyFont(family: string, { name, data }: StoredFont) {
  const face = new FontFace(family, data);
  await face.load();
  document.fonts.add(face);
  faces.set(family, face);
  names[family] = name;
}

function getStoreKey(family: string) {
  return family === OWN_FONT ? STORE_KEY : `${STORE_KEY}-${family}`;
}
