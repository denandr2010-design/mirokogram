export type CoverPalette = { hue: number; saturation: number; secondHue: number };

const FALLBACK_HUES = [262, 330, 205, 158, 24, 290, 188, 350];
const FALLBACK_SATURATION = 0.62;
const SAMPLE_SIDE = 12;
const HUE_STEP = 30;
const MIN_HUE_DISTANCE = 45;
const MIN_SECOND_SHARE = 0.12;
const SECOND_HUE_SHIFT = 40;
const palettes = new Map<string, Promise<CoverPalette>>();

// A dark and rich shade of the cover for the backdrop of the player. Tracks without a cover get one of their own.
export async function getCoverColor(coverUrl: string | undefined, seed: string) {
  const { hue, saturation } = await getCoverPalette(coverUrl, seed);
  return `hsl(${hue} ${Math.round(Math.min(saturation, 0.6) * 100)}% 22%)`;
}

/** The main color of the cover and the one that stands out next to it */
export function getCoverPalette(coverUrl: string | undefined, seed: string) {
  if (!coverUrl) return Promise.resolve(getFallbackPalette(seed));
  let palette = palettes.get(coverUrl);
  if (!palette) {
    palette = measurePalette(coverUrl).catch(() => getFallbackPalette(seed));
    palettes.set(coverUrl, palette);
  }
  return palette;
}

export function getFallbackHue(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) % 9973;
  return FALLBACK_HUES[hash % FALLBACK_HUES.length];
}

function getFallbackPalette(seed: string): CoverPalette {
  const hue = getFallbackHue(seed);
  return { hue, saturation: FALLBACK_SATURATION, secondHue: (hue + SECOND_HUE_SHIFT) % 360 };
}

async function measurePalette(url: string): Promise<CoverPalette> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE_SIDE;
  canvas.height = SAMPLE_SIDE;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, SAMPLE_SIDE, SAMPLE_SIDE);
  const { data } = context.getImageData(0, 0, SAMPLE_SIDE, SAMPLE_SIDE);

  // Bright colors outweigh the grey that an average would turn into
  let [red, green, blue, total] = [0, 0, 0, 0];
  const shares = new Map<number, number>();
  for (let i = 0; i < data.length; i += 4) {
    const range = Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
    const weight = 1 + range;
    red += data[i] * weight;
    green += data[i + 1] * weight;
    blue += data[i + 2] * weight;
    total += weight;
    const step = Math.round(toHue(data[i], data[i + 1], data[i + 2]) / HUE_STEP) % (360 / HUE_STEP);
    shares.set(step, (shares.get(step) || 0) + range);
  }

  const hue = Math.round(toHue(red / total, green / total, blue / total));
  const colorTotal = Array.from(shares.values()).reduce((sum, share) => sum + share, 0);
  const [second] = Array.from(shares).filter(([step, share]) => (
    getHueDistance(step * HUE_STEP, hue) >= MIN_HUE_DISTANCE && share >= colorTotal * MIN_SECOND_SHARE
  )).sort(([, a], [, b]) => b - a);
  return {
    hue,
    saturation: toSaturation(red / total, green / total, blue / total),
    secondHue: second ? second[0] * HUE_STEP : (hue + SECOND_HUE_SHIFT) % 360,
  };
}

function toHue(red: number, green: number, blue: number) {
  const max = Math.max(red, green, blue);
  const range = max - Math.min(red, green, blue);
  if (!range) return 0;
  let hue = (red - green) / range + 4;
  if (max === red) hue = ((green - blue) / range + 6) % 6;
  else if (max === green) hue = (blue - red) / range + 2;
  return hue * 60;
}

function toSaturation(red: number, green: number, blue: number) {
  const max = Math.max(red, green, blue) / 255;
  const min = Math.min(red, green, blue) / 255;
  return max === min ? 0 : (max - min) / (1 - Math.abs(max + min - 1));
}

function getHueDistance(a: number, b: number) {
  const distance = Math.abs(a - b) % 360;
  return Math.min(distance, 360 - distance);
}
