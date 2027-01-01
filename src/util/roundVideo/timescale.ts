const HEAD_SIZE = 512 * 1024;
const TAG_LENGTH = 4;
const VERSION_OFFSET = 4;
// Version, creation and modification dates, which are twice as long in the newer version
const TIMESCALE_OFFSET = 16;
const LONG_TIMESCALE_OFFSET = 24;
const HANDLER_OFFSET = 12;

const requestByUrl = new Map<string, Promise<number | undefined>>();

/** The browser doesn't tell it, so it is read from the header of the MP4 file */
export function fetchVideoTimescale(url: string) {
  let request = requestByUrl.get(url);
  if (!request) {
    request = fetchHead(url).then(readVideoTimescale).catch(() => {
      requestByUrl.delete(url);
      return undefined;
    });
    requestByUrl.set(url, request);
  }
  return request;
}

async function fetchHead(url: string) {
  if (url.startsWith('blob:')) {
    const blob = await (await fetch(url)).blob();
    return blob.arrayBuffer();
  }

  const response = await fetch(url, { headers: { range: `bytes=0-${HEAD_SIZE - 1}` } });
  return response.arrayBuffer();
}

export function readVideoTimescale(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  let headerStart = findTag(view, 'mdhd', 0);

  while (headerStart !== undefined) {
    const handlerStart = findTag(view, 'hdlr', headerStart);
    if (handlerStart === undefined) return undefined;

    if (hasTag(view, 'vide', handlerStart + HANDLER_OFFSET)) {
      const isLong = view.getUint8(headerStart + VERSION_OFFSET) === 1;
      return view.getUint32(headerStart + (isLong ? LONG_TIMESCALE_OFFSET : TIMESCALE_OFFSET));
    }
    headerStart = findTag(view, 'mdhd', handlerStart);
  }

  return undefined;
}

function findTag(view: DataView, tag: string, start: number) {
  for (let i = start; i <= view.byteLength - TAG_LENGTH; i++) {
    if (hasTag(view, tag, i)) return i;
  }
  return undefined;
}

function hasTag(view: DataView, tag: string, offset: number) {
  if (offset + TAG_LENGTH > view.byteLength) return false;
  for (let i = 0; i < TAG_LENGTH; i++) {
    if (view.getUint8(offset + i) !== tag.charCodeAt(i)) return false;
  }
  return true;
}
