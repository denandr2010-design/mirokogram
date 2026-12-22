// A small file can unpack into a picture of gigabytes and close the page on a phone, so the size of a stranger's picture
// is read from its header before the picture is drawn

const HEADER_SIZE = 256 * 1024;
const JPEG_FRAMES = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

export async function readImageSize(blob: Blob): Promise<[width: number, height: number] | undefined> {
  const view = new DataView(await blob.slice(0, HEADER_SIZE).arrayBuffer());
  try {
    return readPng(view) || readGif(view) || readWebp(view) || readJpeg(view);
  } catch {
    return undefined;
  }
}

function readText(view: DataView, offset: number, length: number) {
  return Array.from({ length }, (_, i) => String.fromCharCode(view.getUint8(offset + i))).join('');
}

function readPng(view: DataView): [number, number] | undefined {
  return readText(view, 1, 3) === 'PNG' ? [view.getUint32(16), view.getUint32(20)] : undefined;
}

function readGif(view: DataView): [number, number] | undefined {
  return readText(view, 0, 4) === 'GIF8' ? [view.getUint16(6, true), view.getUint16(8, true)] : undefined;
}

function readWebp(view: DataView): [number, number] | undefined {
  if (readText(view, 0, 4) !== 'RIFF' || readText(view, 8, 4) !== 'WEBP') return undefined;
  const kind = readText(view, 12, 4);
  if (kind === 'VP8X') {
    const readSide = (offset: number) => (view.getUint16(offset, true) | (view.getUint8(offset + 2) << 16)) + 1;
    return [readSide(24), readSide(27)];
  }
  if (kind === 'VP8L') {
    const bits = view.getUint32(21, true);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff];
}

function readJpeg(view: DataView): [number, number] | undefined {
  if (view.getUint16(0) !== 0xffd8) return undefined;
  let offset = 2;
  while (offset < view.byteLength - 9) {
    if (view.getUint8(offset) !== 0xff) return undefined;
    const marker = view.getUint8(offset + 1);
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (JPEG_FRAMES.has(marker)) return [view.getUint16(offset + 7), view.getUint16(offset + 5)];
    offset += 2 + view.getUint16(offset + 2);
  }
  return undefined;
}
