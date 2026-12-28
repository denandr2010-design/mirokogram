import { type ClipFrame, decodeClip } from './decodeClip';

export type AlphaVideoRequest =
  | { type: 'start'; id: number; canvas: OffscreenCanvas; key: string; file: Blob; side: number; loopLimit?: number }
  | { type: 'toggle'; id: number; isPlaying: boolean }
  | { type: 'stop'; id: number };
export type AlphaVideoResponse = { type: 'ready' | 'ended' | 'failed'; id: number };

type Player = {
  id: number;
  canvas: OffscreenCanvas;
  context: OffscreenCanvasRenderingContext2D;
  key: string;
  file: Blob;
  side: number;
  loopLimit?: number;
  isPlaying: boolean;
  isStopped?: boolean;
  isReady?: boolean;
  wake?: NoneToVoidFunction;
};
type Clip = { frames: Promise<ClipFrame[]>; size: number };

// Frames of small clips are kept, since the same emoji is usually seen many times. Large ones are decoded as they play
const MAX_KEPT_SIDE = 128;
const MAX_KEPT_SIZE = 40 * 1024 * 1024;
const MAX_DECODING = 4;
const MAX_LAG = 250;

const players = new Map<number, Player>();
const clips = new Map<string, Clip>();
const waiting: NoneToVoidFunction[] = [];
let decodingCount = 0;

self.onmessage = ({ data }: MessageEvent<AlphaVideoRequest>) => {
  if (data.type === 'start') {
    const {
      id, canvas, key, file, side, loopLimit,
    } = data;
    const player: Player = {
      id, canvas, context: canvas.getContext('2d')!, key, file, side, loopLimit, isPlaying: false,
    };
    players.set(id, player);
    play(player).catch(() => {
      if (!player.isStopped) answer('failed', id);
    });
    return;
  }

  const player = players.get(data.id);
  if (!player) return;
  if (data.type === 'toggle') {
    player.isPlaying = data.isPlaying;
  } else {
    player.isStopped = true;
    players.delete(data.id);
  }
  player.wake?.();
};

async function play(player: Player) {
  for (let i = 0; player.loopLimit === undefined || i < player.loopLimit; i++) {
    await waitToPlay(player);
    if (player.isStopped) return;
    if (player.side <= MAX_KEPT_SIDE) {
      await show(player, await getKeptFrames(player));
    } else {
      await takeTurn();
      try {
        await show(player, decodeClip(player.file, player.side));
      } finally {
        passTurn();
      }
    }
    if (player.isStopped) return;
  }
  answer('ended', player.id);
}

async function show(player: Player, frames: Iterable<ClipFrame> | AsyncIterable<ClipFrame>) {
  let startedAt: number | undefined;
  let endsAt = 0;
  for await (const frame of frames) {
    if (!player.isPlaying) {
      await waitToPlay(player);
      startedAt = undefined;
    }
    if (player.isStopped) return;

    const now = performance.now();
    if (startedAt === undefined || now - startedAt - frame.startsAt > MAX_LAG) startedAt = now - frame.startsAt;
    await sleep(startedAt + frame.startsAt - now);
    if (player.isStopped) return;
    draw(player, frame.image);
    endsAt = startedAt + frame.endsAt;
  }
  await sleep(endsAt - performance.now());
}

function draw(player: Player, image: ImageData) {
  const { canvas, context } = player;
  if (canvas.width !== image.width || canvas.height !== image.height) {
    canvas.width = image.width;
    canvas.height = image.height;
  }
  context.putImageData(image, 0, 0);
  if (!player.isReady) {
    player.isReady = true;
    answer('ready', player.id);
  }
}

function getKeptFrames({ key, file, side }: Player) {
  const clipKey = `${key} ${side}`;
  const known = clips.get(clipKey);
  if (known) {
    // The order of the map tells which one has been used last
    clips.delete(clipKey);
    clips.set(clipKey, known);
    return known.frames;
  }

  const clip: Clip = { frames: decodeWhole(file, side), size: 0 };
  clips.set(clipKey, clip);
  clip.frames.then((frames) => {
    clip.size = frames.reduce((total, { image }) => total + image.data.length, 0);
    let total = [...clips.values()].reduce((sum, { size }) => sum + size, 0);
    for (const [otherKey, other] of clips) {
      if (total <= MAX_KEPT_SIZE || other === clip) break;
      total -= other.size;
      clips.delete(otherKey);
    }
  }, () => clips.delete(clipKey));
  return clip.frames;
}

async function decodeWhole(file: Blob, side: number) {
  await takeTurn();
  try {
    const frames: ClipFrame[] = [];
    for await (const frame of decodeClip(file, side)) frames.push(frame);
    return frames;
  } finally {
    passTurn();
  }
}

// A phone has few decoders
async function takeTurn() {
  if (decodingCount < MAX_DECODING) {
    decodingCount++;
    return;
  }
  await new Promise<void>((resolve) => {
    waiting.push(resolve);
  });
}

function passTurn() {
  const next = waiting.shift();
  if (next) next();
  else decodingCount--;
}

async function waitToPlay(player: Player) {
  while (!player.isPlaying && !player.isStopped) {
    await new Promise<void>((resolve) => {
      player.wake = resolve;
    });
  }
}

function sleep(duration: number) {
  return duration > 0 ? new Promise<void>((resolve) => {
    setTimeout(resolve, duration);
  }) : undefined;
}

function answer(type: AlphaVideoResponse['type'], id: number) {
  self.postMessage({ type, id } satisfies AlphaVideoResponse);
}
