import { type Block, parseBlocks } from './blocks';
import { DECOR_OPTIONS, getDecorImage } from './decor';

// How a profile looks: the same rules draw the user's own look and the looks of other Mirokogram users. A look of
// another person comes from outside, so it holds only names from the lists below and never any styles of its own.

export type Decor = {
  key: string;
  // Percents of the avatar and degrees
  size: number;
  x: number;
  y: number;
  angle: number;
  isBehind: boolean;
  isFlipped: boolean;
  motion: string;
  glow: string;
  // Degrees by which the colors are turned
  hue: number;
  opacity: number;
};

export type AvatarLook = {
  shape: string;
  ring: string;
  ringStyle: string;
  // Percents of the avatar
  ringWidth: number;
  decors: Decor[];
};

export type AvatarPlace = 'profile' | 'list' | 'chat';

// An avatar outside of the profile looks as in the previous place unless it has a look of its own
export type PlaceLook = AvatarLook & { mode: '' | 'own' | 'none' };

export type PageLook = {
  back: string;
  dim: number;
  blur: number;
  x: number;
  zoom: number;
  isScrolling: boolean;
  effect: string;
  text: string;
  font: string;
  blockFill: number;
  blockBlur: number;
  blockRadius: number;
  blockColor: string;
  hasBlockBorder: boolean;
};

export type RowLook = { back: string; dim: number; y: number };

export type Look = AvatarLook & {
  banner: string;
  dim: number;
  bannerY: number;
  bannerZoom: number;
  bannerBlur: number;
  hasSound: boolean;
  isInList: boolean;
  // Without a background of its own the row of the chat list takes the banner
  row: RowLook;
  color: string;
  font: string;
  glow: string;
  list: PlaceLook;
  chat: PlaceLook;
  page: PageLook;
  blocks: Block[];
};

export type LookMedia = { url: string; posterUrl?: string; isVideo?: boolean; isOverlay?: boolean };

export type LookPlaces = {
  avatar: string;
  name: string;
  profile: string;
  row: string;
  page: string;
};

export const OWN_PICTURE = 'picture';

export const PROFILE_GRADIENTS: Record<string, string> = {
  sunset: '#ff512f, #dd2476, #7b2ff7',
  ocean: '#00c6ff, #0072ff, #3a1c71',
  neon: '#f441a5, #7c4dff, #03a9f4',
  forest: '#11998e, #38ef7d',
  space: '#0f0c29, #5b3cc4, #24243e',
  gold: '#8e6b1f, #ffd700, #b8860b',
  rainbow: '#ff4d4d, #ffb84d, #5bd66f, #4da6ff, #b266ff',
  mono: '#434343, #9a9a9a, #2b2b2b',
  fire: '#ffd000, #ff5a00, #c4001d',
  ice: '#e0f7ff, #6fd3ff, #2f6bff',
  candy: '#ff9ad5, #ffd1f0, #9ad8ff',
  toxic: '#d4ff00, #39ff14, #008f39',
  blood: '#ff1f3d, #6b0012, #1a0005',
  aurora: '#00ffa3, #03e1ff, #dc1fff',
  peach: '#ffecd2, #fcb69f, #ff7e8a',
  night: '#0b0f2b, #1d2b64, #0b0f2b',
  black: '#000000, #0c0c10',
};

export const AVATAR_SHAPES: Record<string, string> = {
  hexagon: 'polygon(25% 3%, 75% 3%, 100% 50%, 75% 97%, 25% 97%, 0 50%)',
  diamond: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)',
  star: 'polygon(50% 0, 63% 31%, 98% 35%, 72% 58%, 80% 93%, 50% 75%, 20% 93%, 28% 58%, 2% 35%, 37% 31%)',
  shield: 'polygon(50% 0, 95% 14%, 95% 55%, 50% 100%, 5% 55%, 5% 14%)',
  octagon: 'polygon(30% 0, 70% 0, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0 70%, 0 30%)',
};

export const NAME_FONTS: Record<string, string> = {
  yeseva: '"MG Yeseva"',
  playfair: '"MG Playfair"',
  lobster: '"MG Lobster"',
  pacifico: '"MG Pacifico"',
  marck: '"MG Marck"',
  caveat: '"MG Caveat"',
  neucha: '"MG Neucha"',
  comfortaa: '"MG Comfortaa"',
  unbounded: '"MG Unbounded"',
  russo: '"MG Russo"',
  pixel: '"MG Pixel"',
};

export const GLOW_COLORS: Record<string, string> = {
  white: '#ffffff',
  pink: '#ff5fa8',
  red: '#ff3b30',
  orange: '#ff9500',
  gold: '#ffd700',
  green: '#34e07a',
  blue: '#3f9dff',
  purple: '#a66bff',
  black: '#000000',
};
export const GLOW_BY_COLOR = 'auto';
export const RING_STYLES = {
  neon: 1, double: 1, dashed: 1, dots: 1, pulse: 1,
};
export const DECOR_MOTIONS = {
  swing: 1, pulse: 1, spin: 1, bounce: 1, blink: 1, still: 1,
};
export const PAGE_EFFECTS = {
  snow: 1, hearts: 1, sakura: 1, stars: 1, bubbles: 1, sparks: 1,
};
export const PAGE_TEXTS = { light: 1, dark: 1 };

export const MIN_DECOR_SIZE = 30;
export const MAX_DECOR_SIZE = 180;
export const MAX_DECOR_SHIFT = 60;
export const MAX_DECORS = 6;
// Pictures of the user's own in the order of their places in the store
export const OWN_DECOR_KEYS = ['picture', 'picture2', 'picture3', 'picture4', 'picture5'];
export const DEFAULT_DECOR: Decor = {
  key: '',
  size: 100,
  x: 0,
  y: 0,
  angle: 0,
  isBehind: false,
  isFlipped: false,
  motion: '',
  glow: '',
  hue: 0,
  opacity: 100,
};
export const MAX_DIM = 80;
export const MAX_BLUR = 40;
export const MAX_RADIUS = 40;
export const DEFAULT_RING_WIDTH = 4;
export const DEFAULT_RADIUS = 24;
const DECOR_KEYS = new Set([...DECOR_OPTIONS.map(([key]) => key), ...OWN_DECOR_KEYS]);

const COLOR = /^#[\da-f]{6}$/i;
const COLOR_LIST = /^#[\da-f]{6}(?:, ?#[\da-f]{6}){1,3}$/i;

type Source = Record<string, unknown>;

export function parseLook(json: string): Look | undefined {
  let source: Source;
  try {
    source = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (!source || typeof source !== 'object') return undefined;

  return {
    ...parseAvatarLook(source),
    banner: pickGradient(source.banner, OWN_PICTURE),
    dim: pickNumber(source.dim, 0, MAX_DIM, 0),
    bannerY: pickNumber(source.bannerY, 0, 100, 50),
    bannerZoom: pickNumber(source.bannerZoom, 100, 250, 100),
    bannerBlur: pickNumber(source.bannerBlur, 0, MAX_BLUR, 0),
    hasSound: source.hasSound === true,
    isInList: source.isInList === true,
    row: parseRowLook(source.row),
    color: pickGradient(source.color),
    font: pickName(source.font, NAME_FONTS),
    glow: pickColor(source.glow, GLOW_BY_COLOR),
    list: parsePlaceLook(source.list),
    chat: parsePlaceLook(source.chat),
    page: parsePageLook(source.page),
    blocks: parseBlocks(source.blocks),
  };
}

/** What stays by default isn't written, as a message holds only 4096 characters */
export function writeLook(look: Look) {
  return JSON.stringify(look, (_, value) => {
    if (value === '' || value === false) return undefined;
    return value;
  });
}

export function parsePlaceLook(source: unknown): PlaceLook {
  const fields = getFields(source);
  return { ...parseAvatarLook(fields), mode: fields.mode === 'own' || fields.mode === 'none' ? fields.mode : '' };
}

function parseAvatarLook(source: Source): AvatarLook {
  return {
    shape: pickName(source.shape, { ...AVATAR_SHAPES, squircle: 1 }),
    ring: pickGradient(source.ring, OWN_PICTURE),
    ringStyle: pickName(source.ringStyle, RING_STYLES),
    ringWidth: pickNumber(source.ringWidth, 1, 12, DEFAULT_RING_WIDTH),
    // The first looks had one decoration
    decors: parseDecors(source.decors || [{
      key: source.decor, size: source.decorSize, x: source.decorX, y: source.decorY, angle: source.decorAngle,
    }]),
  };
}

function parseRowLook(value: unknown): RowLook {
  const source = getFields(value);
  return {
    back: pickGradient(source.back, OWN_PICTURE),
    dim: pickNumber(source.dim, 0, MAX_DIM, 0),
    y: pickNumber(source.y, 0, 100, 50),
  };
}

function parsePageLook(value: unknown): PageLook {
  const source = getFields(value);
  return {
    back: pickGradient(source.back, OWN_PICTURE),
    dim: pickNumber(source.dim, 0, MAX_DIM, 0),
    blur: pickNumber(source.blur, 0, MAX_BLUR, 0),
    x: pickNumber(source.x, 0, 100, 50),
    zoom: pickNumber(source.zoom, 100, 250, 100),
    isScrolling: source.isScrolling === true,
    effect: pickName(source.effect, PAGE_EFFECTS),
    text: pickName(source.text, PAGE_TEXTS),
    font: pickName(source.font, NAME_FONTS),
    blockFill: pickNumber(source.blockFill, 0, 100, 100),
    blockBlur: pickNumber(source.blockBlur, 0, MAX_BLUR, 0),
    blockRadius: pickNumber(source.blockRadius, 0, MAX_RADIUS, DEFAULT_RADIUS),
    blockColor: pickColor(source.blockColor),
    hasBlockBorder: source.hasBlockBorder === true,
  };
}

export function parseDecors(source: unknown): Decor[] {
  if (!Array.isArray(source)) return [];
  return source.filter((item) => item && typeof item === 'object' && DECOR_KEYS.has(item.key))
    .slice(0, MAX_DECORS)
    .map((item: Source) => ({
      key: String(item.key),
      size: pickNumber(item.size, MIN_DECOR_SIZE, MAX_DECOR_SIZE, DEFAULT_DECOR.size),
      x: pickNumber(item.x, -MAX_DECOR_SHIFT, MAX_DECOR_SHIFT, 0),
      y: pickNumber(item.y, -MAX_DECOR_SHIFT, MAX_DECOR_SHIFT, 0),
      angle: pickNumber(item.angle, -180, 180, 0),
      isBehind: item.isBehind === true,
      isFlipped: item.isFlipped === true,
      motion: pickName(item.motion, DECOR_MOTIONS),
      glow: pickColor(item.glow),
      hue: pickNumber(item.hue, 0, 360, 0),
      opacity: pickNumber(item.opacity, 10, 100, 100),
    }));
}

function getFields(value: unknown): Source {
  return value && typeof value === 'object' ? value as Source : {};
}

function pickName(value: unknown, allowed: Record<string, unknown>, extra?: string) {
  return typeof value === 'string' && (value === extra || Object.hasOwn(allowed, value)) ? value : '';
}

function pickGradient(value: unknown, extra?: string) {
  if (typeof value === 'string' && COLOR_LIST.test(value)) return value;
  return pickName(value, PROFILE_GRADIENTS, extra);
}

function pickColor(value: unknown, extra?: string) {
  if (typeof value === 'string' && COLOR.test(value)) return value;
  return pickName(value, GLOW_COLORS, extra);
}

function pickNumber(value: unknown, min: number, max: number, defaultValue: number) {
  // eslint-disable-next-line no-null/no-null
  const number = value === undefined || value === null ? NaN : Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : defaultValue;
}

/** Colors of a ready gradient or of one that the user has mixed */
export function getGradientColors(value: string) {
  if (COLOR_LIST.test(value)) return value;
  return Object.hasOwn(PROFILE_GRADIENTS, value) ? PROFILE_GRADIENTS[value] : undefined;
}

export function getColor(value: string) {
  if (COLOR.test(value)) return value;
  return Object.hasOwn(GLOW_COLORS, value) ? GLOW_COLORS[value] : undefined;
}

export function getAvatarLook(look: Look, place: AvatarPlace): AvatarLook {
  if (place === 'profile') return look;
  const current = look[place];
  if (current.mode === 'own') return current;
  if (current.mode === 'none') return NO_AVATAR_LOOK;
  return getAvatarLook(look, place === 'chat' ? 'list' : 'profile');
}

const NO_AVATAR_LOOK: AvatarLook = {
  shape: '', ring: '', ringStyle: '', ringWidth: DEFAULT_RING_WIDTH, decors: [],
};

export function getHasPage({ page }: Look, hasPicture: boolean) {
  return page.back === OWN_PICTURE ? hasPicture : Boolean(page.back);
}

export function getIsOwnDecor(key: string) {
  return OWN_DECOR_KEYS.includes(key);
}

export function buildDecors(decors: Decor[], getOwnUrl: (key: string) => string | undefined) {
  return decors.flatMap((decor) => {
    const ownUrl = getIsOwnDecor(decor.key) ? getOwnUrl(decor.key) : undefined;
    const image = ownUrl ? `url("${ownUrl}")` : getDecorImage(decor.key);
    return image ? [{ ...decor, image }] : [];
  });
}

export function getMediaImage({ url, posterUrl, isVideo }: LookMedia) {
  const imageUrl = isVideo ? posterUrl : url;
  return imageUrl ? `url("${imageUrl}")` : 'linear-gradient(#17212b, #17212b)';
}
