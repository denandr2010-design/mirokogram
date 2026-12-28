import {
  AVATAR_SHAPES, type AvatarLook, type AvatarPlace, DEFAULT_RADIUS, getAvatarLook, getColor, getGradientColors,
  getHasPage, getMediaImage, GLOW_BY_COLOR, type Look, type LookMedia, type LookPlaces, NAME_FONTS, OWN_PICTURE,
} from './look';

const SMALL_FONTS = new Set(['unbounded', 'pixel']);
const BLOCKS_BY_TEXT: Record<string, string> = { light: '#1c1c1e', dark: '#ffffff' };
// Shares of the size of the picture
const MAX_OUTER_FRAME = 12;
const OWN_FRAME_RATIO = 1.75;
const OVERLAY_MARGIN = 11.5;
const MIN_FRAME = 1.5;
const AVATAR_PLACES: AvatarPlace[] = ['profile', 'list', 'chat'];

export function buildLookRules(
  look: Look, media: Partial<Record<'banner' | 'frame' | 'page' | 'row', LookMedia>>, places: LookPlaces,
  isStill: boolean,
) {
  return [
    ...buildBannerRules(look, media.banner, places.profile, isStill),
    ...buildRowRules(look, look.row.back ? media.row : media.banner, places.row),
    ...buildPlaceRules(look, media.frame, places.avatar, isStill),
    ...buildNameRules(look, places.name),
    ...buildPageRules(look, Boolean(media.page), places.page),
  ].join('\n');
}

function buildBannerRules(
  look: Look, banner: LookMedia | undefined, profile: string, isStill: boolean,
) {
  const rules: string[] = [];
  const isOwn = look.banner === OWN_PICTURE;
  const image = buildBackImage(look.banner, banner);
  if (!image) return rules;

  const isMoving = !isStill && !isOwn;
  const place = `:is(${profile} .mg-ownBanner, ${profile}.mg-ownBanner)`;
  const shade = buildShade(look.dim);
  const position = `50% ${look.bannerY}%`;
  const scale = isOwn ? look.bannerZoom / 100 + look.bannerBlur / 200 : 1;
  const lens = `${scale === 1 ? '' : `scale: ${scale}; transform-origin: ${position};`}
    ${look.bannerBlur ? `filter: blur(${look.bannerBlur}px);` : ''}`;

  rules.push(`${place} { isolation: isolate; }
    ${place}::before { content: ""; position: absolute; z-index: -1; inset: ${isMoving ? '-45%' : 0};
      background: ${isOwn ? '' : `${shade}, `}${image} ${position} / cover; ${lens}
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
  if (isOwn) {
    rules.push(`${place}::after { content: ""; position: absolute; z-index: -1; inset: 0; background: ${shade}; }`);
    if (banner!.isVideo) rules.push(`${place} > .mg-ownVideo { object-position: ${position}; ${lens} }`);
  }
  return rules;
}

function buildRowRules(look: Look, media: LookMedia | undefined, row: string) {
  const isBanner = !look.row.back;
  const image = buildBackImage(look.row.back || look.banner, media);
  if (!look.isInList || !image) return [];
  const shade = buildShade(isBanner ? look.dim : look.row.dim);
  return [`${row} { position: relative; isolation: isolate; }
    ${row}::before { content: ""; position: absolute; z-index: -1; inset: 0 0 0 28%; border-radius: inherit;
      pointer-events: none; background: ${shade}, ${image} 50% ${isBanner ? look.bannerY : look.row.y}% / cover;
      opacity: 0.85; -webkit-mask-image: linear-gradient(90deg, transparent, #000 75%);
      mask-image: linear-gradient(90deg, transparent, #000 75%); }`];
}

function buildBackImage(back: string, media: LookMedia | undefined) {
  if (back === OWN_PICTURE) return media && getMediaImage(media);
  const colors = getGradientColors(back);
  return colors && `linear-gradient(120deg, ${colors})`;
}

function buildShade(dim: number) {
  return `linear-gradient(rgb(0 0 0 / ${dim}%), rgb(0 0 0 / ${dim}%))`;
}

function buildPlaceRules(look: Look, frame: LookMedia | undefined, avatar: string, isStill: boolean) {
  const isSame = !look.list.mode && !look.chat.mode;
  if (isSame) return buildAvatarRules(look, frame, avatar, isStill);
  return AVATAR_PLACES.flatMap((place) => (
    buildAvatarRules(getAvatarLook(look, place), frame, `${avatar}.mg-at-${place}`, isStill)));
}

function buildAvatarRules(
  {
    shape, ring, ringStyle, ringWidth, decors,
  }: AvatarLook, frame: LookMedia | undefined, avatar: string, isStill: boolean,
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
  const colors = getGradientColors(ring);
  const ownFrame = ring === OWN_PICTURE ? frame : undefined;
  if (ownFrame && !ownFrame.isOverlay) {
    rules.push(...buildFrameSize(avatar, ringWidth * OWN_FRAME_RATIO), `
      ${avatar}::before { content: ""; position: absolute; z-index: -1; inset: calc(-1 * var(--mg-frame)); ${clip}
        background: ${getMediaImage(ownFrame)} center / cover; }
      ${avatar} > .mg-ownVideo { ${clip} inset: calc(-1 * var(--mg-frame));
        width: calc(100% + 2 * var(--mg-frame)); height: calc(100% + 2 * var(--mg-frame)); }`);
  } else if (colors) {
    const list = colors.split(/, ?/);
    const isTurning = !isStill && !polygon && shape !== 'squircle';
    const isDouble = ringStyle === 'double';
    const width = isDouble ? ringWidth * 1.7 : ringWidth;
    const animations = [
      isTurning && 'mg-ring 4s linear infinite',
      !isStill && ringStyle === 'pulse' && 'mg-pulse 1.4s ease-in-out infinite alternate',
    ].filter(Boolean);
    rules.push(...buildFrameSize(avatar, width), `
      ${avatar}::before { content: ""; position: absolute; z-index: -1; inset: calc(-1 * var(--mg-frame)); ${clip}
        background: conic-gradient(${colors}, ${list[0]}); ${buildRingStyle(ringStyle, width, list)}
        ${animations.length ? `animation: ${animations.join(', ')};` : ''} }`);
  }

  if (ownFrame?.isOverlay) {
    rules.push(...buildFrameSize(avatar, ringWidth + OVERLAY_MARGIN), `
      ${avatar}::before { content: ""; position: absolute; z-index: 1; inset: calc(-1 * var(--mg-frame));
        pointer-events: none; background: url("${ownFrame.url}") center / contain no-repeat; }`);
  }

  if (rules.length || decors.length) rules.push(`${avatar} { isolation: isolate; }`);
  return rules;
}

// A frame grows around the picture, which keeps its size. Only next to the ring of stories it has to fit inside
function buildFrameSize(avatar: string, width: number) {
  const outer = Math.min(width, MAX_OUTER_FRAME);
  const withStory = `${avatar}:is(.with-story-circle, .with-story-solid)`;
  return [
    `${avatar} { --mg-frame: max(${MIN_FRAME}px, ${outer}%); }`,
    outer < width ? `${avatar} > .inner { scale: ${1 - (width - outer) / 50}; }` : '',
    `${withStory} { --mg-frame: 0px; }
    ${withStory} > .inner { scale: ${1 - width / 50}; }`,
  ];
}

function buildRingStyle(style: string, frameWidth: number, colors: string[]) {
  const setMask = (mask: string) => `-webkit-mask: ${mask}; mask: ${mask};`;
  // The mask is measured by the whole frame, not by the picture
  const width = 50 * frameWidth / (50 + frameWidth);
  switch (style) {
    case 'neon':
    case 'pulse':
      return `filter: drop-shadow(0 0 2px ${colors[0]}) drop-shadow(0 0 7px ${colors[1]});`;
    case 'double':
      return setMask(`radial-gradient(closest-side, #000 ${100 - width * 1.2}%, transparent ${100 - width * 1.15}%
        ${100 - width * 0.7}%, #000 ${100 - width * 0.65}%)`);
    case 'dashed':
      return setMask('repeating-conic-gradient(#000 0 22deg, transparent 23deg 29deg, #000 30deg)');
    case 'dots':
      return setMask('repeating-conic-gradient(#000 0 5deg, transparent 6deg 11deg, #000 12deg)');
    default:
      return '';
  }
}

function buildNameRules({ color, font, glow }: Look, name: string) {
  const rules: string[] = [];
  const colors = getGradientColors(color);
  if (colors) {
    // A name that scrolls moves in a layer of its own, which the background of the whole name doesn't reach
    rules.push(`${name}:not(:has(.marquee-content)), ${name} .marquee-content {
      background: linear-gradient(90deg, ${colors}); background-clip: text;
      -webkit-background-clip: text; -webkit-text-fill-color: transparent; text-shadow: none !important; }`);
  }
  if (NAME_FONTS[font]) {
    rules.push(`${name} { font-family: ${NAME_FONTS[font]}, var(--font-family); letter-spacing: 0;
      ${SMALL_FONTS.has(font) ? 'font-size: 0.82em;' : ''} }`);
  }
  const glowColor = glow === GLOW_BY_COLOR ? colors?.split(/, ?/)[1] || '#fff' : getColor(glow);
  if (glowColor) {
    rules.push(`${name} { overflow: visible; text-shadow: none !important;
      filter: drop-shadow(0 0 2px ${glowColor}) drop-shadow(0 0 7px ${glowColor}); }
      .Chat .title:has(> ${name}), .mg-hero-title:has(${name}) { padding-inline: 0.625rem;
        margin-inline: -0.625rem; }`);
  }
  return rules;
}

function buildPageRules(look: Look, hasPicture: boolean, place: string) {
  const { page } = look;
  const rules: string[] = [];
  if (page.effect) rules.push(`${place} { isolation: isolate; }`);
  if (getHasPage(look, hasPicture)) {
    rules.push(`${place} { isolation: isolate; --fade-mask-color: transparent; --profile-info-bg: transparent; }
      ${place} .mg-hero-background { background-color: transparent; }
      ${place} .mg-hero:not(.mg-hero-open) .mg-hero-background {
        --page-fade: linear-gradient(#000 60%, transparent); -webkit-mask-image: var(--page-fade);
        mask-image: var(--page-fade); }
      ${place} .mg-hero-edge { background: linear-gradient(rgb(0 0 0 / 40%), transparent);
        -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px);
        -webkit-mask-image: linear-gradient(#000 70%, transparent); mask-image: linear-gradient(#000 70%,
          transparent); }`);
  }
  if (page.text) {
    const [color, rgb] = page.text === 'light' ? ['#fff', '255 255 255'] : ['#000', '0 0 0'];
    rules.push(`${place} { color: ${color}; --color-text: ${color};
      --color-text-secondary: rgb(${rgb} / 68%); }`);
  }
  if (NAME_FONTS[page.font]) {
    rules.push(`${place} { font-family: ${NAME_FONTS[page.font]}, var(--font-family); }`);
  }

  // A chosen color of the text has to be readable in the theme of whoever looks
  const color = getColor(page.blockColor) || BLOCKS_BY_TEXT[page.text];
  if (color || page.blockFill !== 100) {
    // The variable can't be made of itself, so the columns keep a copy of it
    rules.push(`${place} { --color-island: color-mix(in srgb, ${color || 'var(--mg-island)'}
      ${page.blockFill}%, transparent); }`);
  }
  if (page.blockRadius !== DEFAULT_RADIUS) {
    rules.push(`${place} { --border-radius-island: ${page.blockRadius}px; }`);
  }
  if (page.blockBlur && page.blockFill < 100) {
    rules.push(`${place} .mg-island { -webkit-backdrop-filter: blur(${page.blockBlur}px) saturate(140%);
      backdrop-filter: blur(${page.blockBlur}px) saturate(140%); }`);
  }
  if (page.hasBlockBorder) {
    rules.push(`${place} .mg-island { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-text) 22%,
      transparent); }`);
  }
  return rules;
}
