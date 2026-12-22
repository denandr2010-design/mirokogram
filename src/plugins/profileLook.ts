import { MAIN_IDB_STORE } from '../util/browser/idb';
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

const STORE_KEY = 'mirokogram-profile-picture';
const MAX_SIDE = 1280;

let pictureUrl: string | undefined;
let styleElement: HTMLStyleElement | undefined;

export function initProfileLook() {
  subscribeToFeatures(applyProfileLook);
  applyProfileLook();
  void MAIN_IDB_STORE.get<Blob>(STORE_KEY).then((picture) => {
    if (!picture) return;
    pictureUrl = URL.createObjectURL(picture);
    applyProfileLook();
  }).catch(() => undefined);
}

export function getHasOwnPicture() {
  return Boolean(pictureUrl);
}

export async function addOwnPicture(file: File) {
  const picture = await shrinkPicture(file);
  await MAIN_IDB_STORE.set(STORE_KEY, picture);
  if (pictureUrl) URL.revokeObjectURL(pictureUrl);
  pictureUrl = URL.createObjectURL(picture);
  setFeature('profileLook', true);
  setFeature('profileBanner', OWN_PICTURE);
}

async function shrinkPicture(file: File) {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Этот файл не открывается как картинка');
  });
  const ratio = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * ratio);
  canvas.height = Math.round(bitmap.height * ratio);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Картинка не сохранилась'))), 'image/jpeg', 0.88);
  });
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
  if (!getIsFeatureOn('profileLook')) return rules.join('\n');

  const isEverywhere = getIsFeatureOn('profileLookInChats');
  const isStill = getIsFeatureOn('profileStill');
  const avatar = isEverywhere ? '.mg-ownAvatar' : '.mg-ownProfile .mg-ownAvatar';
  const name = isEverywhere ? '.mg-ownName' : '.mg-ownProfile .mg-ownName';

  const banner = getFeatureText('profileBanner');
  const bannerImage = banner === OWN_PICTURE
    ? pictureUrl && `url("${pictureUrl}")` : PROFILE_GRADIENTS[banner]
      && `linear-gradient(120deg, ${PROFILE_GRADIENTS[banner]})`;
  if (bannerImage) {
    const isMoving = !isStill && banner !== OWN_PICTURE;
    const dim = getFeatureNumber('profileBannerDim', 15);
    const place = ':is(.mg-ownProfile .mg-ownBanner, .mg-ownProfile.mg-ownBanner)';
    rules.push(`${place} { isolation: isolate; }
      ${place}::before { content: ""; position: absolute; z-index: -1; inset: ${isMoving ? '-45%' : 0};
        background: linear-gradient(rgb(0 0 0 / ${dim}%), rgb(0 0 0 / ${dim}%)), ${bannerImage} center / cover;
        ${isMoving ? 'animation: mg-banner 16s ease-in-out infinite alternate;' : ''} }
      .mg-ownProfile :is(.status, .fullName, .mg-hero-subtitle) { color: #fff;
        text-shadow: 0 1px 3px rgb(0 0 0 / 45%); }`);
  }

  const shape = getFeatureText('avatarShape');
  if (AVATAR_SHAPES[shape]) {
    rules.push(`${avatar} { --radius: 0; }
      ${avatar} > .inner { border-radius: 0; clip-path: ${AVATAR_SHAPES[shape]}; }`);
  } else if (shape === 'squircle') {
    rules.push(`${avatar} { --radius: 28%; }`);
  }

  const ring = PROFILE_GRADIENTS[getFeatureText('avatarRing')];
  if (ring) {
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
