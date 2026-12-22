import { MAIN_IDB_STORE } from '../util/browser/idb';
import { getFeatureText, OWN_FONT, setFeature } from './features';

type StoredFont = { name: string; data: ArrayBuffer };

const STORE_KEY = 'mirokogram-font';
const MAX_SIZE = 10 * 1024 * 1024;

let fontFace: FontFace | undefined;
let fontName: string | undefined;

export function getOwnFontName() {
  return fontName;
}

export async function loadOwnFont() {
  const stored = await MAIN_IDB_STORE.get<StoredFont>(STORE_KEY).catch(() => undefined);
  if (stored) await applyFont(stored).catch(() => undefined);
}

export async function addOwnFont(file: File) {
  if (file.size > MAX_SIZE) throw new Error('Файл шрифта больше 10 МБ');
  const font = { name: file.name.replace(/\.\w+$/, ''), data: await file.arrayBuffer() };
  try {
    await applyFont(font);
  } catch (err) {
    throw new Error('Это не шрифт. Подойдут файлы TTF, OTF и WOFF2', { cause: err });
  }
  await MAIN_IDB_STORE.set(STORE_KEY, font);
  setFeature('font', OWN_FONT);
}

export async function removeOwnFont() {
  if (fontFace) document.fonts.delete(fontFace);
  fontFace = undefined;
  fontName = undefined;
  await MAIN_IDB_STORE.del(STORE_KEY);
  setFeature('font', getFeatureText('font') === OWN_FONT ? '' : getFeatureText('font'));
}

async function applyFont({ name, data }: StoredFont) {
  const newFace = new FontFace(OWN_FONT, data);
  await newFace.load();
  if (fontFace) document.fonts.delete(fontFace);
  document.fonts.add(newFace);
  fontFace = newFace;
  fontName = name;
}
