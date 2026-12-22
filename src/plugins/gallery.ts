import { createStore, delMany, entries, setMany } from 'idb-keyval';

import { createPosterForVideo } from '../util/files';

// A website can't look into the photo library of the phone. Whatever the user has picked once stays in a gallery of
// our own on this device, so the next time it is a tap away.

export type GalleryItem = {
  id: string;
  date: number;
  file: File;
  thumb: Blob;
  isVideo?: boolean;
};

type StoredItem = Omit<GalleryItem, 'id' | 'file'> & { data: Blob; name: string };

const STORE = createStore('mirokogram-gallery', 'items');
const MAX_ITEMS = 300;
const MAX_STORED_SIZE = 60 * 1024 * 1024;
const THUMB_SIDE = 360;
const THUMB_QUALITY = 0.8;

const thumbUrls = new Map<string, string>();
let items: GalleryItem[] | undefined;
let sequence = 0;

export async function loadGallery() {
  if (!items) {
    const stored = await entries<string, StoredItem>(STORE).catch(() => []);
    items = stored.map(([id, { data, name, ...rest }]) => ({
      id, file: new File([data], name, { type: data.type }), ...rest,
    })).sort((a, b) => b.date - a.date);
  }
  return items;
}

export function getThumbUrl({ id, thumb }: GalleryItem) {
  let url = thumbUrls.get(id);
  if (!url) {
    url = URL.createObjectURL(thumb);
    thumbUrls.set(id, url);
  }
  return url;
}

export async function addToGallery(files: File[]) {
  const known = await loadGallery();
  const added: GalleryItem[] = [];
  const picked: GalleryItem[] = [];
  for (const file of files) {
    const same = known.find((item) => (
      item.file.name === file.name && item.file.size === file.size));
    if (same) {
      picked.push(same);
      continue;
    }
    const isVideo = file.type.startsWith('video/');
    const thumb = await buildThumb(file, isVideo).catch(() => undefined);
    if (!thumb) continue;
    // Later files are shown first, and the picked ones keep their order
    const item = {
      id: `${Date.now()}-${sequence++}`, date: Date.now() - added.length, file, thumb, isVideo: isVideo || undefined,
    };
    added.push(item);
    picked.push(item);
  }

  items = [...added, ...known];
  const extra = items.slice(MAX_ITEMS);
  items = items.slice(0, MAX_ITEMS);
  // Without room on the phone the photos are still here until the app is closed
  void setMany(added.filter(({ file }) => file.size <= MAX_STORED_SIZE).map(({ id, file, ...rest }) => [
    id, { ...rest, data: file, name: file.name } satisfies StoredItem,
  ]), STORE).catch(() => undefined);
  if (extra.length) void removeFromGallery(extra.map(({ id }) => id));
  return picked;
}

export async function removeFromGallery(ids: string[]) {
  items = items?.filter(({ id }) => !ids.includes(id));
  ids.forEach((id) => {
    const url = thumbUrls.get(id);
    if (url) URL.revokeObjectURL(url);
    thumbUrls.delete(id);
  });
  await delMany(ids, STORE).catch(() => undefined);
}

async function buildThumb(file: File, isVideo: boolean) {
  let source: Blob = file;
  if (isVideo) {
    const url = URL.createObjectURL(file);
    try {
      const poster = await createPosterForVideo(url);
      if (!poster) return undefined;
      source = await (await fetch(poster)).blob();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  const bitmap = await createImageBitmap(source);
  const ratio = Math.max(THUMB_SIDE / bitmap.width, THUMB_SIDE / bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_SIDE;
  canvas.height = THUMB_SIDE;
  const width = bitmap.width * ratio;
  const height = bitmap.height * ratio;
  canvas.getContext('2d')!.drawImage(bitmap, (THUMB_SIDE - width) / 2, (THUMB_SIDE - height) / 2, width, height);
  bitmap.close();
  return new Promise<Blob | undefined>((resolve) => {
    canvas.toBlob((blob) => resolve(blob || undefined), 'image/jpeg', THUMB_QUALITY);
  });
}
