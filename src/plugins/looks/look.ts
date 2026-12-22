import { DECOR_OPTIONS, getDecorImage } from './decor';

// How a profile looks: the same rules draw the user's own look and the looks of other Mirokogram users. A look of
// another person comes from outside, so it holds only names from the lists below and never any styles of its own.

export type Look = {
  banner: string;
  dim: number;
  isInList: boolean;
  shape: string;
  ring: string;
  decor: string;
  color: string;
  font: string;
  glow: string;
};

export type LookMedia = { url: string; posterUrl?: string; isVideo?: boolean; isOverlay?: boolean };

export type LookPlaces = {
  avatar: string;
  name: string;
  profile: string;
  row: string;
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

const SMALL_FONTS = new Set(['unbounded', 'pixel']);
const MAX_DIM = 80;
// Twenty units of the drawing on each side stick out of the avatar
const DECOR_INSET = '-30%';
const OVERLAY_SIZE = '69%';

export function parseLook(json: string): Look | undefined {
  let source: Record<string, unknown>;
  try {
    source = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (!source || typeof source !== 'object') return undefined;

  const pick = (key: string, allowed: Record<string, unknown>, extra?: string) => {
    const value = source[key];
    return typeof value === 'string' && (value === extra || Object.hasOwn(allowed, value)) ? value : '';
  };
  const decors = Object.fromEntries(DECOR_OPTIONS);
  const dim = Number(source.dim);
  return {
    banner: pick('banner', PROFILE_GRADIENTS, OWN_PICTURE),
    dim: dim >= 0 && dim <= MAX_DIM ? dim : 0,
    isInList: source.isInList === true,
    shape: pick('shape', { ...AVATAR_SHAPES, squircle: 1 }),
    ring: pick('ring', PROFILE_GRADIENTS, OWN_PICTURE),
    decor: pick('decor', decors),
    color: pick('color', PROFILE_GRADIENTS),
    font: pick('font', NAME_FONTS),
    glow: pick('glow', GLOW_COLORS, GLOW_BY_COLOR),
  };
}

export function buildLookRules(
  look: Look,
  media: { banner?: LookMedia; frame?: LookMedia },
  { avatar, name, profile, row }: LookPlaces,
  isStill: boolean,
) {
  const rules: string[] = [];
  const isOwnBanner = look.banner === OWN_PICTURE;
  const gradient = PROFILE_GRADIENTS[look.banner];
  const bannerImage = isOwnBanner ? media.banner && getMediaImage(media.banner)
    : gradient && `linear-gradient(120deg, ${gradient})`;

  if (bannerImage) {
    const isMoving = !isStill && !isOwnBanner;
    const place = `:is(${profile} .mg-ownBanner, ${profile}.mg-ownBanner)`;
    const shade = `linear-gradient(rgb(0 0 0 / ${look.dim}%), rgb(0 0 0 / ${look.dim}%))`;
    rules.push(`${place} { isolation: isolate; }
      ${place}::before { content: ""; position: absolute; z-index: -1; inset: ${isMoving ? '-45%' : 0};
        background: ${shade}, ${bannerImage} center / cover;
        ${isMoving ? 'animation: mg-banner 16s ease-in-out infinite alternate;' : ''} }
      ${profile} :is(.status, .fullName, .mg-hero-subtitle) { color: #fff;
        text-shadow: 0 1px 3px rgb(0 0 0 / 45%); }`);
    // The banner melts into the menu below. On a light page the white text needs more of it
    rules.push(`${profile} .mg-hero-background { height: calc(100% + 1.25rem);
        --banner-fade: linear-gradient(#000 52%, rgb(0 0 0 / 72%) 70%, rgb(0 0 0 / 30%) 87%,
          transparent);
        -webkit-mask-image: var(--banner-fade); mask-image: var(--banner-fade); }
      ${profile}.mg-hero-open .mg-hero-background { height: 100%; }
      html.theme-light ${profile} .mg-hero-background {
        --banner-fade: linear-gradient(#000 78%, rgb(0 0 0 / 45%) 90%, transparent); }`);
    if (isOwnBanner && media.banner!.isVideo) {
      rules.push(`${place}::after { content: ""; position: absolute; z-index: -1; inset: 0; background: ${shade}; }`);
    }
    if (look.isInList) {
      rules.push(`${row} { position: relative; isolation: isolate; }
        ${row}::before { content: ""; position: absolute; z-index: -1; inset: 0 0 0 28%; border-radius: inherit;
          pointer-events: none; background: ${shade}, ${bannerImage} center / cover; opacity: 0.85;
          -webkit-mask-image: linear-gradient(90deg, transparent, #000 75%);
          mask-image: linear-gradient(90deg, transparent, #000 75%); }`);
    }
  }

  rules.push(...buildAvatarRules(look, media.frame, avatar, profile, isStill), ...buildNameRules(look, name));
  return rules.join('\n');
}

function buildAvatarRules(
  { shape, ring, decor }: Look, frame: LookMedia | undefined, avatar: string, profile: string, isStill: boolean,
) {
  const rules: string[] = [];
  const polygon = AVATAR_SHAPES[shape];
  if (polygon) {
    rules.push(`${avatar} { --radius: 0; }
      ${avatar} > .inner { border-radius: 0; clip-path: ${polygon}; }`);
  } else if (shape === 'squircle') {
    rules.push(`${avatar} { --radius: 28%; }`);
  }

  // What lies under the picture is `::before`, and what lies over it is `::after`
  const clip = `border-radius: ${polygon ? 0 : 'var(--radius)'}; ${polygon ? `clip-path: ${polygon};` : ''}`;
  const colors = PROFILE_GRADIENTS[ring];
  const ownFrame = ring === OWN_PICTURE ? frame : undefined;
  if (ownFrame && !ownFrame.isOverlay) {
    rules.push(`${avatar} > .inner { scale: 0.86; }
      ${avatar}::before { content: ""; position: absolute; z-index: -1; inset: 0; ${clip}
        background: ${getMediaImage(ownFrame)} center / cover; }
      ${avatar} > .mg-ownVideo { ${clip} }`);
  } else if (colors) {
    const isTurning = !isStill && !polygon && shape !== 'squircle';
    rules.push(`${avatar} > .inner { scale: 0.92; }
      ${avatar}::before { content: ""; position: absolute; z-index: -1; inset: 0; ${clip}
        background: conic-gradient(${colors}, ${colors.split(', ')[0]});
        ${isTurning ? 'animation: mg-ring 4s linear infinite;' : ''} }`);
  }

  const decorImage = getDecorImage(decor);
  const overlay = ownFrame?.isOverlay ? ownFrame : undefined;
  const layers = [
    decorImage && `${decorImage} center / contain no-repeat`,
    overlay && `url("${overlay.url}") center / ${OVERLAY_SIZE} no-repeat`,
  ].filter(Boolean);
  if (layers.length) {
    rules.push(`${avatar}::after { content: ""; position: absolute; z-index: 2; inset: ${DECOR_INSET};
        pointer-events: none; border-radius: 0; background: ${layers.join(', ')}; }`);
    if (overlay) rules.push(`${avatar} > .inner { scale: 0.84; }`);
    if (decorImage && !overlay && !isStill) {
      rules.push(`${avatar}:is(${profile} *)::after { animation: mg-float 2.2s ease-in-out infinite alternate; }`);
    }
  }
  if (rules.length) rules.push(`${avatar} { isolation: isolate; }`);
  return rules;
}

function buildNameRules({ color, font, glow }: Look, name: string) {
  const rules: string[] = [];
  const colors = PROFILE_GRADIENTS[color];
  if (colors) {
    rules.push(`${name} { background: linear-gradient(90deg, ${colors}); background-clip: text;
      -webkit-background-clip: text; -webkit-text-fill-color: transparent; text-shadow: none !important; }`);
  }
  if (NAME_FONTS[font]) {
    rules.push(`${name} { font-family: ${NAME_FONTS[font]}, var(--font-family); letter-spacing: 0;
      ${SMALL_FONTS.has(font) ? 'font-size: 0.82em;' : ''} }`);
  }
  const glowColor = glow === GLOW_BY_COLOR ? colors?.split(', ')[1] || '#fff' : GLOW_COLORS[glow];
  if (glowColor) {
    rules.push(`${name} { overflow: visible; text-shadow: none !important;
      filter: drop-shadow(0 0 2px ${glowColor}) drop-shadow(0 0 7px ${glowColor}); }
      .Chat .title:has(> ${name}), .mg-hero-title:has(${name}) { padding-inline: 0.625rem;
        margin-inline: -0.625rem; }`);
  }
  return rules;
}

function getMediaImage({ url, posterUrl, isVideo }: LookMedia) {
  const imageUrl = isVideo ? posterUrl : url;
  return imageUrl ? `url("${imageUrl}")` : 'linear-gradient(#17212b, #17212b)';
}
