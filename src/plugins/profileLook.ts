import { MAIN_IDB_STORE } from '../util/browser/idb';
import { createPosterForVideo, fetchBlob, preloadVideo } from '../util/files';
import { pause } from '../util/schedulers';
import { BLOCK_SLOTS, buildOwnBlock, fillBlocks } from './looks/blocks';
import {
  type AvatarPlace, buildDecors, DEFAULT_DECOR, DEFAULT_RADIUS, DEFAULT_RING_WIDTH, getAvatarLook, getGradientColors,
  GLOW_BY_COLOR, type Look, type LookMedia, OWN_DECOR_KEYS, OWN_PICTURE, parseDecors,
} from './looks/look';
import { buildLookRules } from './looks/lookRules';
import {
  getOwnBlocks, getOwnDecors, getOwnPlaceLook, setOwnBlocks, setOwnDecors, setOwnPlaceLook,
} from './looks/ownDecors';
import { getFeatureNumber, getFeatureText, getIsFeatureOn, setFeature, subscribeToFeatures } from './features';

export type OwnMediaKind = FeatureMediaKind | typeof DECOR_KINDS[number] | typeof BLOCK_KINDS[number];
export type FeatureMediaKind = 'banner' | 'frame' | 'page' | 'row';

type OwnMedia = {
  data: Blob;
  isVideo?: boolean;
  // What is seen until the video starts, and instead of it when iOS doesn't let it play
  poster?: Blob;
  // A frame with a hole goes over the picture, and one without a hole goes under it
  isOverlay?: boolean;
};

const STORE_KEYS: Record<OwnMediaKind, string> = {
  banner: 'mirokogram-profile-picture',
  frame: 'mirokogram-avatar-frame',
  decor: 'mirokogram-avatar-decor',
  decor2: 'mirokogram-avatar-decor-2',
  decor3: 'mirokogram-avatar-decor-3',
  decor4: 'mirokogram-avatar-decor-4',
  decor5: 'mirokogram-avatar-decor-5',
  page: 'mirokogram-profile-page',
  row: 'mirokogram-list-banner',
  block1: 'mirokogram-profile-block-1',
  block2: 'mirokogram-profile-block-2',
  block3: 'mirokogram-profile-block-3',
  block4: 'mirokogram-profile-block-4',
};
// The places of own decorations go in the order of `OWN_DECOR_KEYS`
export const DECOR_KINDS = ['decor', 'decor2', 'decor3', 'decor4', 'decor5'] as const;
export const BLOCK_KINDS = ['block1', 'block2', 'block3', 'block4'] as const;
export const OWN_MEDIA_KINDS: OwnMediaKind[] = ['banner', 'frame', 'page', 'row', ...DECOR_KINDS, ...BLOCK_KINDS];
// They are seen only on the page of a profile
export const PAGE_MEDIA_KINDS: OwnMediaKind[] = ['page', ...BLOCK_KINDS];
const MEDIA_FEATURES = {
  banner: 'profileBanner', frame: 'avatarRing', page: 'pageBack', row: 'rowBanner',
};
const MAX_SIDE = 1280;
const MAX_AVATAR_SIDE = 512;
const MB = 1024 * 1024;
const MAX_ANIMATION_SIZE = 20 * MB;
export const MAX_VIDEO_SIZE = 60 * MB;
const ANIMATED_TYPES = new Set(['image/gif', 'image/webp', 'image/apng']);
const ALPHA_SAMPLE = 32;
const TRANSPARENT = 100;
const VIDEO_TIMEOUT = 4000;

const shown: Partial<Record<OwnMediaKind, LookMedia>> = {};
const mediaListeners = new Set<NoneToVoidFunction>();
let styleElement: HTMLStyleElement | undefined;

const OWN_PLACES = {
  avatar: '.mg-ownAvatar', name: '.mg-ownName', profile: '.mg-ownProfile', row: '.mg-ownRow', page: '.mg-ownPage',
};

export function initProfileLook() {
  // The glow used to be a switch
  if (getIsFeatureOn('nameGlow')) setFeature('nameGlow', GLOW_BY_COLOR);
  // There used to be one decoration with a setting for each of its numbers
  const oldDecor = getFeatureText('avatarDecor');
  if (oldDecor) {
    setOwnDecors(parseDecors([{
      key: oldDecor,
      size: getFeatureNumber('decorSize', 100),
      x: getFeatureNumber('decorX', 0),
      y: getFeatureNumber('decorY', 0),
      angle: getFeatureNumber('decorAngle', 0),
    }]));
    setFeature('avatarDecor', '');
  }
  subscribeToFeatures(applyProfileLook);
  applyProfileLook();
  OWN_MEDIA_KINDS.forEach((kind) => {
    void MAIN_IDB_STORE.get<OwnMedia | Blob>(STORE_KEYS[kind]).then((media) => {
      if (media) showMedia(kind, media instanceof Blob ? { data: media } : media);
    }).catch(() => undefined);
  });
}

export function getHasOwnMedia(featureKey: string) {
  const kind = (Object.keys(MEDIA_FEATURES) as FeatureMediaKind[]).find((key) => MEDIA_FEATURES[key] === featureKey);
  return Boolean(kind && shown[kind]);
}

export function getIsOwnMediaUsed(kind: OwnMediaKind) {
  return getIsMediaUsed(getOwnLook(), kind);
}

export function getIsMediaUsed(look: Look, kind: OwnMediaKind) {
  if (kind === 'banner') return look.banner === OWN_PICTURE;
  if (kind === 'page') return look.page.back === OWN_PICTURE;
  if (kind === 'row') return look.isInList && look.row.back === OWN_PICTURE;
  const avatars = [look, getAvatarLook(look, 'list'), getAvatarLook(look, 'chat')];
  if (kind === 'frame') return avatars.some(({ ring }) => ring === OWN_PICTURE);
  const blockIndex = BLOCK_KINDS.findIndex((current) => current === kind);
  if (blockIndex >= 0) {
    return look.blocks.some((block) => block.type === 'picture' && block.slot === blockIndex + 1 && !block.isHidden);
  }
  const decorKey = OWN_DECOR_KEYS[DECOR_KINDS.findIndex((current) => current === kind)];
  return avatars.some(({ decors }) => decors.some(({ key }) => key === decorKey));
}

export function getShownOwnDecors(place: AvatarPlace) {
  if (!getIsFeatureOn('profileLook')) return undefined;
  const { decors } = getAvatarLook(getOwnLook(), place);
  return buildDecors(decors, (key) => shown[DECOR_KINDS[OWN_DECOR_KEYS.indexOf(key)]]?.url);
}

export function getOwnVideoUrl(kind: 'banner' | 'frame') {
  const media = shown[kind];
  const isChosen = getIsFeatureOn('profileLook') && getIsOwnMediaUsed(kind);
  return isChosen && media?.isVideo && !getIsFeatureOn('profileStill') ? media.url : undefined;
}

export function getOwnPage() {
  return getIsFeatureOn('profileLook') ? { look: getOwnLook(), media: shown } : undefined;
}

export function subscribeToOwnMedia(listener: NoneToVoidFunction) {
  const unsubscribe = subscribeToFeatures(listener);
  mediaListeners.add(listener);
  return () => {
    unsubscribe();
    mediaListeners.delete(listener);
  };
}

export async function addOwnDecor(file: File, place: AvatarPlace) {
  const usedKeys = (['profile', 'list', 'chat'] as const).flatMap((current) => getOwnDecors(current))
    .map(({ key }) => key);
  const index = OWN_DECOR_KEYS.findIndex((key) => !usedKeys.includes(key));
  if (index < 0) throw new Error(`Своих украшений может быть не больше ${OWN_DECOR_KEYS.length}`);
  await saveMedia(DECOR_KINDS[index], file);
  setOwnDecors([...getOwnDecors(place), { ...DEFAULT_DECOR, key: OWN_DECOR_KEYS[index] }], place);
}

export async function addOwnMedia(kind: FeatureMediaKind, file: File, place: AvatarPlace = 'profile') {
  await saveMedia(kind, file);
  setFeature('profileLook', true);
  if (kind === 'row') setFeature('bannerInList', true);
  if (kind === 'frame' && place !== 'profile') setOwnPlaceLook(place, { ring: OWN_PICTURE });
  else setFeature(MEDIA_FEATURES[kind], OWN_PICTURE);
}

/** Without a place the picture gets a new block */
export async function addBlockPicture(file: File, slot?: number) {
  const blocks = fillBlocks(getOwnBlocks());
  const usedSlots = blocks.map((block) => (block.type === 'picture' ? block.slot : 0));
  const free = slot || Array.from({ length: BLOCK_SLOTS }, (_, index) => index + 1)
    .find((current) => !usedSlots.includes(current));
  if (!free) throw new Error(`Картинок в блоках может быть не больше ${BLOCK_SLOTS}`);
  await saveMedia(BLOCK_KINDS[free - 1], file);
  if (!slot) setOwnBlocks([buildOwnBlock('picture', blocks, free), ...fillBlocks(getOwnBlocks())]);
}

async function saveMedia(kind: OwnMediaKind, file: File) {
  const media = await buildOwnMedia(kind, file);
  await MAIN_IDB_STORE.set(STORE_KEYS[kind], media);
  showMedia(kind, media);
}

function showMedia(kind: OwnMediaKind, { data, isVideo, poster, isOverlay }: OwnMedia) {
  const previous = shown[kind];
  if (previous) {
    URL.revokeObjectURL(previous.url);
    if (previous.posterUrl) URL.revokeObjectURL(previous.posterUrl);
  }
  shown[kind] = {
    url: URL.createObjectURL(data), posterUrl: poster && URL.createObjectURL(poster), isVideo, isOverlay,
  };
  applyProfileLook();
  mediaListeners.forEach((listener) => listener());
}

async function buildOwnMedia(kind: OwnMediaKind, file: File): Promise<OwnMedia> {
  if (file.type.startsWith('video/')) {
    if (kind.startsWith('decor')) throw new Error('Для украшения подойдёт PNG, WebP или гифка без фона');
    if (file.size > MAX_VIDEO_SIZE) throw new Error('Видео больше 60 МБ. Обрежь его и попробуй ещё раз.');
    const poster = await buildPoster(file, getMaxSide(kind));
    return { data: new Blob([file], { type: file.type }), isVideo: true, poster };
  }

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Этот файл не открывается: нужны фото, гифка или видео');
  });
  const isOverlay = kind === 'frame' && getHasHole(bitmap);
  if (ANIMATED_TYPES.has(file.type)) {
    if (file.size > MAX_ANIMATION_SIZE) throw new Error('Гифка больше 20 МБ. Выбери поменьше.');
    return { data: new Blob([file], { type: file.type }), isOverlay };
  }
  return { data: await drawSmaller(bitmap, bitmap, getMaxSide(kind), getIsOnAvatar(kind)), isOverlay };
}

function getIsOnAvatar(kind: OwnMediaKind) {
  return kind === 'frame' || kind.startsWith('decor');
}

function getMaxSide(kind: OwnMediaKind) {
  return getIsOnAvatar(kind) ? MAX_AVATAR_SIDE : MAX_SIDE;
}

function drawSmaller(
  source: CanvasImageSource, { width, height }: { width: number; height: number }, maxSide: number, hasAlpha?: boolean,
) {
  const ratio = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Картинка не сохранилась'))),
      hasAlpha ? 'image/png' : 'image/jpeg',
      0.88,
    );
  });
}

function getHasHole(bitmap: ImageBitmap) {
  const canvas = document.createElement('canvas');
  canvas.width = ALPHA_SAMPLE;
  canvas.height = ALPHA_SAMPLE;
  const context = canvas.getContext('2d')!;
  context.drawImage(bitmap, 0, 0, ALPHA_SAMPLE, ALPHA_SAMPLE);
  const [, , , alpha] = context.getImageData(ALPHA_SAMPLE / 2, ALPHA_SAMPLE / 2, 1, 1).data;
  return alpha < TRANSPARENT;
}

export async function buildPoster(file: Blob, maxSide = MAX_SIDE) {
  const url = URL.createObjectURL(file);
  try {
    await Promise.race([preloadVideo(url), pause(VIDEO_TIMEOUT)]);
    const posterUrl = await Promise.race([createPosterForVideo(url), pause(VIDEO_TIMEOUT)]);
    if (!posterUrl) return undefined;
    const bitmap = await createImageBitmap(await fetchBlob(posterUrl));
    URL.revokeObjectURL(posterUrl);
    return await drawSmaller(bitmap, bitmap, maxSide);
  } catch {
    throw new Error('Это видео не открывается. Попробуй MP4.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function applyProfileLook() {
  if (!styleElement) {
    styleElement = document.createElement('style');
    document.head.appendChild(styleElement);
  }
  const css = buildProfileStyles();
  if (styleElement.textContent !== css) styleElement.textContent = css;
}

function buildProfileStyles() {
  const bubble = getGradientColors(getFeatureText('bubbleStyle'));
  const rules: string[] = [];
  if (getIsFeatureOn('ownBubbles') && bubble) {
    const lastColor = bubble.split(/, ?/).pop();
    rules.push(`.Message.own > .message-content-wrapper > .message-content:not(.custom-shape),
      .mg-previewOwn { --background-color: ${lastColor}; --color-text: #fff; --accent-color: #fff;
        --color-message-meta-own: rgb(255 255 255 / 75%);
        background-image: linear-gradient(160deg, ${bubble}); color: #fff; }
      .Message.own .message-content:not(.custom-shape) .MessageOutgoingStatus { color: #fff; }`);
  }
  rules.push(`.mg-ownVideo { position: absolute; z-index: -1; inset: 0;
    width: 100%; height: 100%; object-fit: cover; }
    .mg-ownVideo::-webkit-media-controls-start-playback-button { display: none; }`);
  if (!getIsFeatureOn('profileLook')) return rules.join('\n');

  const isEverywhere = getIsFeatureOn('profileLookInChats');
  const {
    avatar, name, profile, row, page,
  } = OWN_PLACES;
  if (!isEverywhere) rules.push(`${avatar}:not(${profile} *) > .mg-decor { display: none; }`);
  rules.push(buildLookRules(getOwnLook(), shown, {
    avatar: isEverywhere ? avatar : `${profile} ${avatar}`,
    name: isEverywhere ? name : `${profile} ${name}`,
    profile,
    row,
    page,
  }, getIsFeatureOn('profileStill')));
  return rules.join('\n');
}

export function getOwnLook(): Look {
  return {
    banner: getFeatureText('profileBanner'),
    dim: getFeatureNumber('profileBannerDim', 15),
    bannerY: getFeatureNumber('bannerY', 50),
    bannerZoom: getFeatureNumber('bannerZoom', 100),
    bannerBlur: getFeatureNumber('bannerBlur', 0),
    hasSound: getIsFeatureOn('bannerSound'),
    isInList: getIsFeatureOn('bannerInList'),
    row: {
      back: getFeatureText('rowBanner'), dim: getFeatureNumber('rowDim', 15), y: getFeatureNumber('rowY', 50),
    },
    shape: getFeatureText('avatarShape'),
    ring: getFeatureText('avatarRing'),
    ringStyle: getFeatureText('ringStyle'),
    ringWidth: getFeatureNumber('ringWidth', DEFAULT_RING_WIDTH),
    decors: getOwnDecors(),
    color: getFeatureText('nameStyle'),
    font: getFeatureText('nameFont'),
    glow: getFeatureText('nameGlow'),
    list: getOwnPlaceLook('list'),
    chat: getOwnPlaceLook('chat'),
    page: {
      back: getFeatureText('pageBack'),
      dim: getFeatureNumber('pageDim', 20),
      blur: getFeatureNumber('pageBlur', 0),
      x: getFeatureNumber('pageX', 50),
      zoom: getFeatureNumber('pageZoom', 100),
      isScrolling: getIsFeatureOn('pageScroll'),
      effect: getFeatureText('pageEffect'),
      text: getFeatureText('pageText'),
      font: getFeatureText('pageFont'),
      blockFill: getFeatureNumber('blockFill', 100),
      blockBlur: getFeatureNumber('blockBlur', 12),
      blockRadius: getFeatureNumber('blockRadius', DEFAULT_RADIUS),
      blockColor: getFeatureText('blockColor'),
      hasBlockBorder: getIsFeatureOn('blockBorder'),
    },
    blocks: getOwnBlocks(),
  };
}

export async function getOwnMediaBlob(kind: OwnMediaKind) {
  const media = await MAIN_IDB_STORE.get<OwnMedia | Blob>(STORE_KEYS[kind]);
  return media instanceof Blob ? { data: media, isOverlay: false } : media;
}
