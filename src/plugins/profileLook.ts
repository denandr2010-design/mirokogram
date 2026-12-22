import { MAIN_IDB_STORE } from '../util/browser/idb';
import { createPosterForVideo, fetchBlob, preloadVideo } from '../util/files';
import { pause } from '../util/schedulers';
import {
  buildDecors, buildLookRules, DEFAULT_DECOR, GLOW_BY_COLOR, type Look, type LookMedia, OWN_DECOR_KEYS, OWN_PICTURE,
  parseDecors, PROFILE_GRADIENTS,
} from './looks/look';
import { getOwnDecors, setOwnDecors } from './looks/ownDecors';
import { getFeatureNumber, getFeatureText, getIsFeatureOn, setFeature, subscribeToFeatures } from './features';

export type OwnMediaKind = 'banner' | 'frame' | 'decor' | 'decor2' | 'decor3';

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
};
// The places of own decorations go in the order of `OWN_DECOR_KEYS`
export const DECOR_KINDS = ['decor', 'decor2', 'decor3'] as const;
export const OWN_MEDIA_KINDS: OwnMediaKind[] = ['banner', 'frame', ...DECOR_KINDS];
const MEDIA_FEATURES = { banner: 'profileBanner', frame: 'avatarRing' };
const MAX_SIDES: Record<OwnMediaKind, number> = {
  banner: 1280, frame: 512, decor: 512, decor2: 512, decor3: 512,
};
const MB = 1024 * 1024;
const MAX_ANIMATION_SIZE = 20 * MB;
const MAX_VIDEO_SIZE = 60 * MB;
const ANIMATED_TYPES = new Set(['image/gif', 'image/webp', 'image/apng']);
const ALPHA_SAMPLE = 32;
const TRANSPARENT = 100;
const VIDEO_TIMEOUT = 4000;

const shown: Partial<Record<OwnMediaKind, LookMedia>> = {};
const mediaListeners = new Set<NoneToVoidFunction>();
let styleElement: HTMLStyleElement | undefined;

const OWN_PLACES = {
  avatar: '.mg-ownAvatar', name: '.mg-ownName', profile: '.mg-ownProfile', row: '.mg-ownRow',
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
  return Boolean(featureKey === MEDIA_FEATURES.frame ? shown.frame : shown.banner);
}

export function getIsOwnMediaUsed(kind: OwnMediaKind) {
  if (kind === 'banner' || kind === 'frame') return getFeatureText(MEDIA_FEATURES[kind]) === OWN_PICTURE;
  return getOwnDecors().some(({ key }) => key === OWN_DECOR_KEYS[DECOR_KINDS.indexOf(kind)]);
}

export function getShownOwnDecors() {
  if (!getIsFeatureOn('profileLook')) return undefined;
  return buildDecors(getOwnDecors(), (key) => shown[DECOR_KINDS[OWN_DECOR_KEYS.indexOf(key)]]?.url);
}

export function getOwnVideoUrl(kind: 'banner' | 'frame') {
  const media = shown[kind];
  const isChosen = getIsFeatureOn('profileLook') && getIsOwnMediaUsed(kind);
  return isChosen && media?.isVideo && !getIsFeatureOn('profileStill') ? media.url : undefined;
}

export function subscribeToOwnMedia(listener: NoneToVoidFunction) {
  const unsubscribe = subscribeToFeatures(listener);
  mediaListeners.add(listener);
  return () => {
    unsubscribe();
    mediaListeners.delete(listener);
  };
}

export async function addOwnDecor(file: File) {
  const kind = DECOR_KINDS.find((current) => !getIsOwnMediaUsed(current));
  if (!kind) throw new Error('Своих украшений может быть не больше трёх');
  const media = await buildOwnMedia(kind, file);
  await MAIN_IDB_STORE.set(STORE_KEYS[kind], media);
  showMedia(kind, media);
  setOwnDecors([...getOwnDecors(), { ...DEFAULT_DECOR, key: OWN_DECOR_KEYS[DECOR_KINDS.indexOf(kind)] }]);
}

export async function addOwnMedia(kind: 'banner' | 'frame', file: File) {
  const media = await buildOwnMedia(kind, file);
  await MAIN_IDB_STORE.set(STORE_KEYS[kind], media);
  showMedia(kind, media);
  setFeature('profileLook', true);
  setFeature(MEDIA_FEATURES[kind], OWN_PICTURE);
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
    if (kind !== 'banner' && kind !== 'frame') throw new Error('Для украшения подойдёт PNG, WebP или гифка без фона');
    if (file.size > MAX_VIDEO_SIZE) throw new Error('Видео больше 60 МБ. Обрежь его и попробуй ещё раз.');
    const poster = await buildPoster(file, MAX_SIDES[kind]);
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
  return { data: await drawSmaller(bitmap, bitmap, MAX_SIDES[kind], kind !== 'banner'), isOverlay };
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

export async function buildPoster(file: Blob, maxSide = MAX_SIDES.banner) {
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
  const bubble = PROFILE_GRADIENTS[getFeatureText('bubbleStyle')];
  const rules: string[] = [];
  if (getIsFeatureOn('ownBubbles') && bubble) {
    const lastColor = bubble.split(', ').pop();
    rules.push(`.Message.own:not(.custom-shape) > .message-content-wrapper > .message-content,
      .mg-previewOwn { --background-color: ${lastColor}; --color-text: #fff; --accent-color: #fff;
        --color-message-meta-own: rgb(255 255 255 / 75%);
        background-image: linear-gradient(160deg, ${bubble}); color: #fff; }
      .Message.own:not(.custom-shape) .MessageOutgoingStatus { color: #fff; }`);
  }
  rules.push(`.mg-ownVideo { position: absolute; z-index: -1; inset: 0;
    width: 100%; height: 100%; object-fit: cover; }
    .mg-ownVideo::-webkit-media-controls-start-playback-button { display: none; }`);
  if (!getIsFeatureOn('profileLook')) return rules.join('\n');

  const isEverywhere = getIsFeatureOn('profileLookInChats');
  const { avatar, name, profile, row } = OWN_PLACES;
  if (!isEverywhere) rules.push(`${avatar}:not(${profile} *) > .mg-decor { display: none; }`);
  rules.push(buildLookRules(getOwnLook(), shown, {
    avatar: isEverywhere ? avatar : `${profile} ${avatar}`,
    name: isEverywhere ? name : `${profile} ${name}`, profile, row,
  }, getIsFeatureOn('profileStill')));
  return rules.join('\n');
}

export function getOwnLook(): Look {
  return {
    banner: getFeatureText('profileBanner'),
    dim: getFeatureNumber('profileBannerDim', 15),
    isInList: getIsFeatureOn('bannerInList'),
    shape: getFeatureText('avatarShape'),
    ring: getFeatureText('avatarRing'),
    decors: getOwnDecors(),
    color: getFeatureText('nameStyle'),
    font: getFeatureText('nameFont'),
    glow: getFeatureText('nameGlow'),
  };
}

export async function getOwnMediaBlob(kind: OwnMediaKind) {
  const media = await MAIN_IDB_STORE.get<OwnMedia | Blob>(STORE_KEYS[kind]);
  return media instanceof Blob ? { data: media, isOverlay: false } : media;
}
