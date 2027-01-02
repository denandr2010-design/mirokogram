import type { ApiRoundVideoEvent, ApiRoundVideoShape } from '../../api/types';

// The server may drop the shape of a round video, so its changes are also noted at the end of the file, in a box that
// players skip. Other apps show a circle then.

const BOX_TYPE = 'free';
const BOX_HEADER_SIZE = 8;
const MARK = 'mirokogram-round:';
// Some files have the shape cut out of the picture too
const CUT_MARK = 'mirokogram-shapes:';
const MAX_NOTE_SIZE = 16 * 1024;
/** Times in the note are in milliseconds */
export const SHAPE_NOTE_TIMESCALE = 1000;

export type RoundVideoShapeChange = {
  shape: ApiRoundVideoShape;
  elapsedMs: number;
};

export type RoundVideoShapeNote = {
  events: ApiRoundVideoEvent[];
  areShapesCut?: boolean;
};

const requestByUrl = new Map<string, Promise<RoundVideoShapeNote | undefined>>();

export function addShapeNote(blob: Blob, changes: RoundVideoShapeChange[]) {
  const note = new TextEncoder().encode(
    MARK + JSON.stringify(changes.map(({ shape, elapsedMs }) => [shape, Math.round(elapsedMs)])),
  );
  if (note.length + BOX_HEADER_SIZE > MAX_NOTE_SIZE) return blob;

  const header = new Uint8Array(BOX_HEADER_SIZE);
  new DataView(header.buffer).setUint32(0, BOX_HEADER_SIZE + note.length);
  header.set(new TextEncoder().encode(BOX_TYPE), BOX_HEADER_SIZE / 2);
  return new Blob([blob, header, note], { type: blob.type });
}

export function fetchShapeNote(url: string, size?: number) {
  let request = requestByUrl.get(url);
  if (!request) {
    request = fetchTail(url, size).then(parseShapeNote).catch(() => {
      requestByUrl.delete(url);
      return undefined;
    });
    requestByUrl.set(url, request);
  }
  return request;
}

async function fetchTail(url: string, size?: number) {
  if (url.startsWith('blob:')) {
    const blob = await (await fetch(url)).blob();
    return blob.slice(-MAX_NOTE_SIZE).text();
  }
  if (!size) return '';

  const start = Math.max(size - MAX_NOTE_SIZE, 0);
  const response = await fetch(url, { headers: { range: `bytes=${start}-${size - 1}` } });
  return response.text();
}

/** The file may come from anyone */
export function parseShapeNote(tail: string): RoundVideoShapeNote | undefined {
  const mark = [MARK, CUT_MARK].find((option) => tail.includes(option));
  if (!mark) return undefined;

  const changes = JSON.parse(tail.slice(tail.lastIndexOf(mark) + mark.length)) as unknown;
  if (!Array.isArray(changes)) return undefined;

  const events = changes.map((change): ApiRoundVideoEvent | undefined => {
    const [shape, elapsedMs] = Array.isArray(change) ? change : [];
    const isShape = shape === 'circle' || shape === 'heart' || shape === 'hexagon' || shape === 'squircle';
    if (!isShape || !Number.isFinite(elapsedMs)) return undefined;
    return {
      type: 'shape', shape, pts: elapsedMs, isInstant: !elapsedMs || undefined,
    };
  }).filter(Boolean);

  return events.length ? { events, areShapesCut: mark === CUT_MARK } : undefined;
}
