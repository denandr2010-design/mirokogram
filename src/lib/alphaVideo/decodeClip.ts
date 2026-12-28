import type { InputVideoTrack } from 'mediabunny';
import { BlobSource, EncodedPacketSink, Input, WEBM } from 'mediabunny';

export type ClipFrame = {
  image: ImageData;
  // In milliseconds
  startsAt: number;
  endsAt: number;
};

type Pending = {
  timestamp: number;
  startsAt: number;
  endsAt: number;
  hasAlpha: boolean;
};

const MAX_PENDING = 8;
const WAIT_LIMIT = 3000;

/**
 * Safari plays WebM, but shows transparent places filled with whatever color lies there. The transparency is a second,
 * gray video next to the main one, so here both are decoded and put together
 */
export async function* decodeClip(file: Blob, maxSide: number) {
  const input = new Input({ source: new BlobSource(file), formats: [WEBM] });
  try {
    const track = await input.getPrimaryVideoTrack();
    const config = await track?.getDecoderConfig();
    if (!track || !config || !(await VideoDecoder.isConfigSupported(config)).supported) throw new Error('Unsupported');
    yield* decodeTrack(track, config, await measureClip(track, maxSide));
  } finally {
    input.dispose();
  }
}

async function measureClip(track: InputVideoTrack, maxSide: number) {
  const width = await track.getDisplayWidth();
  const height = await track.getDisplayHeight();
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function* decodeTrack(
  track: InputVideoTrack, config: VideoDecoderConfig, { width, height }: { width: number; height: number },
): AsyncGenerator<ClipFrame> {
  const colorContext = createContext(width, height);
  const alphaContext = createContext(width, height);
  const colors = createFrameDecoder(config);
  const alphas = createFrameDecoder(config);
  const pending: Pending[] = [];

  const merge = ({ timestamp, startsAt, endsAt, hasAlpha }: Pending): ClipFrame => {
    const image = readFrame(colorContext, colors.take(timestamp));
    if (hasAlpha) {
      const { data } = image;
      const { data: alpha } = readFrame(alphaContext, alphas.take(timestamp));
      for (let i = 0; i < data.length; i += 4) data[i + 3] = alpha[i];
    }
    return { image, startsAt, endsAt };
  };
  const getIsReady = ({ timestamp, hasAlpha }: Pending) => (
    colors.has(timestamp) && (!hasAlpha || alphas.has(timestamp)));

  try {
    for await (const packet of new EncodedPacketSink(track).packets()) {
      const chunk = packet.toEncodedVideoChunk();
      const hasAlpha = Boolean(packet.sideData.alpha);
      colors.decode(chunk);
      if (hasAlpha) alphas.decode(packet.alphaToEncodedVideoChunk());
      const startsAt = packet.timestamp * 1000;
      pending.push({
        timestamp: chunk.timestamp, startsAt, endsAt: startsAt + packet.duration * 1000, hasAlpha,
      });
      if (pending.length >= MAX_PENDING) {
        // A decoder may want more before it gives anything back, and then the wait just runs out
        await waitFor(() => getIsReady(pending[0]), colors, alphas).catch(() => undefined);
      }
      while (pending.length && getIsReady(pending[0])) yield merge(pending.shift()!);
    }

    await Promise.all([colors.flush(), alphas.flush()]);
    while (pending.length) {
      await waitFor(() => getIsReady(pending[0]), colors, alphas);
      yield merge(pending.shift()!);
    }
  } finally {
    colors.close();
    alphas.close();
  }
}

function createContext(width: number, height: number) {
  return new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
}

function readFrame(context: OffscreenCanvasRenderingContext2D, frame: VideoFrame) {
  const { width, height } = context.canvas;
  context.clearRect(0, 0, width, height);
  context.drawImage(frame, 0, 0, width, height);
  frame.close();
  return context.getImageData(0, 0, width, height);
}

function createFrameDecoder(config: VideoDecoderConfig) {
  const frames = new Map<number, VideoFrame>();
  let failure: Error | undefined;
  let decoder: VideoDecoder | undefined;

  return {
    decode(chunk: EncodedVideoChunk) {
      if (!decoder) {
        decoder = new VideoDecoder({
          output: (frame) => {
            frames.set(frame.timestamp, frame);
          },
          error: (err) => {
            failure = err;
          },
        });
        decoder.configure(config);
      }
      if (decoder.state === 'configured') decoder.decode(chunk);
    },
    async flush() {
      if (decoder?.state === 'configured') await decoder.flush();
    },
    has: (timestamp: number) => frames.has(timestamp),
    take(timestamp: number) {
      const frame = frames.get(timestamp)!;
      frames.delete(timestamp);
      return frame;
    },
    getFailure: () => failure,
    close() {
      if (decoder && decoder.state !== 'closed') decoder.close();
      frames.forEach((frame) => frame.close());
      frames.clear();
    },
  };
}

async function waitFor(getIsDone: () => boolean, ...decoders: ReturnType<typeof createFrameDecoder>[]) {
  const startedAt = performance.now();
  while (!getIsDone()) {
    const failure = decoders.map((decoder) => decoder.getFailure()).find(Boolean);
    if (failure) throw failure;
    if (performance.now() - startedAt > WAIT_LIMIT) throw new Error('The decoder is silent');
    await new Promise((resolve) => {
      setTimeout(resolve, 4);
    });
  }
}
