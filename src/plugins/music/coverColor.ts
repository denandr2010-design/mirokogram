const FALLBACK_HUES = [262, 330, 205, 158, 24, 290, 188, 350];
const SAMPLE_SIDE = 12;
const colors = new Map<string, Promise<string>>();

// A dark and rich shade of the cover for the backdrop of the player. Tracks without a cover get one of their own.
export function getCoverColor(coverUrl: string | undefined, seed: string) {
  if (!coverUrl) return Promise.resolve(getFallbackColor(seed));
  let color = colors.get(coverUrl);
  if (!color) {
    color = measureColor(coverUrl).catch(() => getFallbackColor(seed));
    colors.set(coverUrl, color);
  }
  return color;
}

export function getFallbackHue(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) % 9973;
  return FALLBACK_HUES[hash % FALLBACK_HUES.length];
}

function getFallbackColor(seed: string) {
  return `hsl(${getFallbackHue(seed)} 45% 24%)`;
}

async function measureColor(url: string) {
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
  for (let i = 0; i < data.length; i += 4) {
    const weight = 1 + Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
    red += data[i] * weight;
    green += data[i + 1] * weight;
    blue += data[i + 2] * weight;
    total += weight;
  }
  return toShade(red / total, green / total, blue / total);
}

function toShade(red: number, green: number, blue: number) {
  const max = Math.max(red, green, blue) / 255;
  const min = Math.min(red, green, blue) / 255;
  const range = max - min;
  const lightness = (max + min) / 2;
  const saturation = range ? range / (1 - Math.abs(2 * lightness - 1)) : 0;
  let hue = 0;
  if (range) {
    if (max === red / 255) hue = ((green - blue) / 255 / range) % 6;
    else if (max === green / 255) hue = (blue - red) / 255 / range + 2;
    else hue = (red - green) / 255 / range + 4;
  }
  return `hsl(${Math.round(hue * 60)} ${Math.round(Math.min(saturation, 0.6) * 100)}% 22%)`;
}
