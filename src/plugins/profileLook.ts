import { MAIN_IDB_STORE } from '../util/browser/idb';
import { createPosterForVideo, fetchBlob, preloadVideo } from '../util/files';
import { pause } from '../util/schedulers';
import { getFeatureNumber, getFeatureText, getIsFeatureOn, setFeature, subscribeToFeatures } from './features';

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

export type OwnMediaKind = 'banner' | 'frame';

type OwnMedia = {
  data: Blob;
  isVideo?: boolean;
  // What is seen until the video starts, and instead of it when iOS doesn't let it play
  poster?: Blob;
  // A frame with a hole goes over the picture, and one without a hole goes under it
  isOverlay?: boolean;
};

type ShownMedia = { url: string; posterUrl?: string; isVideo?: boolean; isOverlay?: boolean };

const STORE_KEYS: Record<OwnMediaKind, string> = {
  banner: 'mirokogram-profile-picture',
  frame: 'mirokogram-avatar-frame',
};
const MEDIA_FEATURES: Record<OwnMediaKind, string> = { banner: 'profileBanner', frame: 'avatarRing' };
const MAX_SIDES: Record<OwnMediaKind, number> = { banner: 1280, frame: 512 };
const MB = 1024 * 1024;
const MAX_ANIMATION_SIZE = 20 * MB;
const MAX_VIDEO_SIZE = 60 * MB;
const ANIMATED_TYPES = new Set(['image/gif', 'image/webp', 'image/apng']);
const ALPHA_SAMPLE = 32;
const TRANSPARENT = 100;
const VIDEO_TIMEOUT = 4000;

const shown: Partial<Record<OwnMediaKind, ShownMedia>> = {};
const mediaListeners = new Set<NoneToVoidFunction>();
let styleElement: HTMLStyleElement | undefined;

export function initProfileLook() {
  subscribeToFeatures(applyProfileLook);
  applyProfileLook();
  (['banner', 'frame'] as const).forEach((kind) => {
    void MAIN_IDB_STORE.get<OwnMedia | Blob>(STORE_KEYS[kind]).then((media) => {
      if (media) showMedia(kind, media instanceof Blob ? { data: media } : media);
    }).catch(() => undefined);
  });
}

export function getHasOwnMedia(featureKey: string) {
  return Boolean(featureKey === MEDIA_FEATURES.frame ? shown.frame : shown.banner);
}

export function getOwnVideoUrl(kind: OwnMediaKind) {
  const media = shown[kind];
  const isChosen = getIsFeatureOn('profileLook') && getFeatureText(MEDIA_FEATURES[kind]) === OWN_PICTURE;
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

export async function addOwnMedia(kind: OwnMediaKind, file: File) {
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
    if (file.size > MAX_VIDEO_SIZE) throw new Error('Видео больше 60 МБ. Обрежь его и попробуй ещё раз.');
    const poster = await buildPoster(file, MAX_SIDES[kind]);
    return { data: new Blob([file], { type: file.type }), isVideo: true, poster };
  }

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Этот файл не открывается: нужны фото, гифка или видео');
  });
  const isOverlay = kind === 'frame' && getHasHole(bitmap);
  if (ANIMATED_TYPES.has(file.type)) {
    if (file.size > MAX_ANIMATION_SIZE) throw new Error('Гифка больше 20 МБ. Выбери поменьше или добавь её как видео.');
    return { data: new Blob([file], { type: file.type }), isOverlay };
  }
  return { data: await drawSmaller(bitmap, bitmap, MAX_SIDES[kind], kind === 'frame'), isOverlay };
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

async function buildPoster(file: File, maxSide: number) {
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

function getMediaImage({ url, posterUrl, isVideo }: ShownMedia) {
  const imageUrl = isVideo ? posterUrl : url;
  return imageUrl ? `url("${imageUrl}")` : 'linear-gradient(#17212b, #17212b)';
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
  if (!getIsFeatureOn('profileLook')) return rules.join('\n');

  const isEverywhere = getIsFeatureOn('profileLookInChats');
  const isStill = getIsFeatureOn('profileStill');
  const avatar = isEverywhere ? '.mg-ownAvatar' : '.mg-ownProfile .mg-ownAvatar';
  const name = isEverywhere ? '.mg-ownName' : '.mg-ownProfile .mg-ownName';

  rules.push(`.mg-ownVideo { position: absolute; z-index: -1; inset: 0;
    width: 100%; height: 100%; object-fit: cover; }
    .mg-ownVideo::-webkit-media-controls-start-playback-button { display: none; }`);

  const banner = getFeatureText('profileBanner');
  const ownBanner = banner === OWN_PICTURE ? shown.banner : undefined;
  const bannerImage = ownBanner
    ? getMediaImage(ownBanner) : PROFILE_GRADIENTS[banner]
      && `linear-gradient(120deg, ${PROFILE_GRADIENTS[banner]})`;
  if (bannerImage) {
    const isMoving = !isStill && banner !== OWN_PICTURE;
    const dim = getFeatureNumber('profileBannerDim', 15);
    const place = ':is(.mg-ownProfile .mg-ownBanner, .mg-ownProfile.mg-ownBanner)';
    const shade = `linear-gradient(rgb(0 0 0 / ${dim}%), rgb(0 0 0 / ${dim}%))`;
    rules.push(`${place} { isolation: isolate; }
      ${place}::before { content: ""; position: absolute; z-index: -1; inset: ${isMoving ? '-45%' : 0};
        background: ${shade}, ${bannerImage} center / cover;
        ${isMoving ? 'animation: mg-banner 16s ease-in-out infinite alternate;' : ''} }
      .mg-ownProfile :is(.status, .fullName, .mg-hero-subtitle) { color: #fff;
        text-shadow: 0 1px 3px rgb(0 0 0 / 45%); }`);
    if (ownBanner?.isVideo) {
      rules.push(`${place}::after { content: ""; position: absolute; z-index: -1; inset: 0; background: ${shade}; }`);
    }
  }

  const shape = getFeatureText('avatarShape');
  if (AVATAR_SHAPES[shape]) {
    rules.push(`${avatar} { --radius: 0; }
      ${avatar} > .inner { border-radius: 0; clip-path: ${AVATAR_SHAPES[shape]}; }`);
  } else if (shape === 'squircle') {
    rules.push(`${avatar} { --radius: 28%; }`);
  }

  const ringKey = getFeatureText('avatarRing');
  const ring = PROFILE_GRADIENTS[ringKey];
  const ownFrame = ringKey === OWN_PICTURE ? shown.frame : undefined;
  if (ownFrame?.isOverlay) {
    rules.push(`${avatar} { isolation: isolate; }
      ${avatar} > .inner { scale: 0.84; }
      ${avatar}::after { content: ""; position: absolute; z-index: 2; inset: -5%; pointer-events: none;
        border-radius: 0; background: url("${ownFrame.url}") center / contain no-repeat; }`);
  } else if (ownFrame) {
    const frameShape = AVATAR_SHAPES[shape];
    const clip = `border-radius: ${frameShape ? 0 : 'var(--radius)'}; ${frameShape ? `clip-path: ${frameShape};` : ''}`;
    rules.push(`${avatar} { isolation: isolate; }
      ${avatar} > .inner { scale: 0.86; }
      ${avatar}::before { content: ""; position: absolute; z-index: -1; inset: 0; ${clip}
        background: ${getMediaImage(ownFrame)} center / cover; }
      ${avatar} > .mg-ownVideo { ${clip} }`);
  } else if (ring) {
    const ringShape = AVATAR_SHAPES[shape];
    // The ring sits under the picture, so it needs no mask and turns on the graphics chip alone
    rules.push(`${avatar} { isolation: isolate; }
      ${avatar} > .inner { scale: 0.92; }
      ${avatar}::after { content: ""; position: absolute; z-index: -1; inset: 0;
        border-radius: ${ringShape ? 0 : 'var(--radius)'}; ${ringShape ? `clip-path: ${ringShape};` : ''}
        background: conic-gradient(${ring}, ${ring.split(', ')[0]});
        ${!isStill && !ringShape && shape !== 'squircle' ? 'animation: mg-ring 4s linear infinite;' : ''} }`);
  }

  const nameStyle = PROFILE_GRADIENTS[getFeatureText('nameStyle')];
  if (nameStyle) {
    const glow = nameStyle.split(', ')[1];
    rules.push(`${name} { background: linear-gradient(90deg, ${nameStyle}); background-clip: text;
      -webkit-background-clip: text; -webkit-text-fill-color: transparent; text-shadow: none !important;
      ${getIsFeatureOn('nameGlow') ? `filter: drop-shadow(0 0 5px ${glow});` : ''} }`);
  }
  return rules.join('\n');
}
