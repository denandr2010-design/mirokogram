import { MEDIA_CACHE_NAME_AVATARS } from '../config';
import { loadPasscodeMeta } from '../util/passcode/meta';

declare const self: ServiceWorkerGlobalScope;

const SIZE = 192;
const BADGE_SIZE = 76;
const BADGE_RADIUS = 20;
const BADGE_GAP = 6;
const AVATAR_SIZE = 180;
const BADGE_PICTURE = 'icon-square-192x192.png';
// An iPhone shows the icon of a web app and nothing else
const IS_ICON_IGNORED = /iPhone|iPad|iPod/.test(navigator.userAgent);

/** The avatar of a chat with the icon of the app on it. The app is closed, so only a downloaded avatar is at hand. */
export async function buildNotificationIcon(chatId: string | undefined, slot: number) {
  if (!chatId || IS_ICON_IGNORED || !('OffscreenCanvas' in self)) return undefined;
  try {
    if (await loadPasscodeMeta()) return undefined;
    const avatar = await findAvatar(chatId, slot);
    return avatar && await drawIcon(avatar);
  } catch {
    return undefined;
  }
}

async function findAvatar(chatId: string, slot: number) {
  const cacheName = `${MEDIA_CACHE_NAME_AVATARS}${slot > 1 ? `_${slot}` : ''}`;
  if (!await self.caches.has(cacheName)) return undefined;
  const cache = await self.caches.open(cacheName);
  const prefix = `/${encodeURIComponent(`avatar${chatId}?`)}`;
  const requests = (await cache.keys()).filter(({ url }) => new URL(url).pathname.startsWith(prefix));
  const response = requests.length ? await cache.match(requests[requests.length - 1]) : undefined;
  return response?.blob();
}

async function drawIcon(avatar: Blob) {
  const badgeUrl = new URL(BADGE_PICTURE, self.registration.scope).href;
  const [picture, badge] = await Promise.all([
    createImageBitmap(avatar),
    self.fetch(badgeUrl).then((response) => response.blob()).then((blob) => createImageBitmap(blob)),
  ]);

  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.save();
  context.beginPath();
  context.arc(AVATAR_SIZE / 2, AVATAR_SIZE / 2, AVATAR_SIZE / 2, 0, Math.PI * 2);
  context.clip();
  context.drawImage(picture, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  context.restore();

  const badgeStart = SIZE - BADGE_SIZE;
  context.globalCompositeOperation = 'destination-out';
  context.beginPath();
  context.roundRect(
    badgeStart - BADGE_GAP, badgeStart - BADGE_GAP, BADGE_SIZE + BADGE_GAP * 2, BADGE_SIZE + BADGE_GAP * 2,
    BADGE_RADIUS + BADGE_GAP,
  );
  context.fill();
  context.globalCompositeOperation = 'source-over';
  context.beginPath();
  context.roundRect(badgeStart, badgeStart, BADGE_SIZE, BADGE_SIZE, BADGE_RADIUS);
  context.clip();
  context.drawImage(badge, badgeStart, badgeStart, BADGE_SIZE, BADGE_SIZE);

  const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
  let text = '';
  bytes.forEach((byte) => {
    text += String.fromCharCode(byte);
  });
  return `data:image/png;base64,${btoa(text)}`;
}
