// Pictures of the rain. They are drawn once, and then only move.

export type StreakLayer = {
  /** Of one repeated picture, in pixels of the page */
  width: number;
  height: number;
  speed: number;
  /** For a picture of this size, in a usual rain */
  count: number;
  length: [min: number, max: number];
  thickness: [min: number, max: number];
  alpha: [min: number, max: number];
};

// From the far drops to the near ones. Periods differ, so the pattern as a whole doesn't seem to repeat
export const STREAK_LAYERS: StreakLayer[] = [{
  width: 380, height: 660, speed: 760, count: 120, length: [13, 24], thickness: [0.7, 1.1], alpha: [0.14, 0.32],
}, {
  width: 440, height: 790, speed: 1120, count: 62, length: [26, 44], thickness: [1, 1.5], alpha: [0.24, 0.48],
}, {
  width: 520, height: 930, speed: 1580, count: 20, length: [46, 78], thickness: [1.5, 2.4], alpha: [0.3, 0.6],
}];
export const PIXELS = 2;
export const SPLASH_WIDTH = 46;
export const SPLASH_HEIGHT = 30;
export const SPLASH_VARIANTS = 5;

const LIGHT_COLOR = '214,228,246';
const DARK_COLOR = '78,98,128';

const random = (min: number, max: number) => min + Math.random() * (max - min);

export function drawStreaks(layer: StreakLayer, density: number, isDark: boolean) {
  const { width, height } = layer;
  const [canvas, context] = createCanvas(width, height);
  const color = isDark ? LIGHT_COLOR : DARK_COLOR;

  for (let i = 0; i < layer.count * density; i++) {
    const x = random(0, width);
    const y = random(0, height);
    const length = random(...layer.length);
    const thickness = random(...layer.thickness);
    const alpha = random(...layer.alpha);
    // What crosses an edge goes on from the opposite one
    [x - width, x, x + width].forEach((left) => {
      [y, y - height].forEach((top) => {
        if (left < -thickness || left > width + thickness || top + length < 0) return;
        drawStreak(context, left, top, length, thickness, color, alpha);
      });
    });
  }
  return toUrl(canvas);
}

function drawStreak(
  context: CanvasRenderingContext2D,
  x: number, y: number, length: number, thickness: number, color: string, alpha: number,
) {
  const gradient = context.createLinearGradient(0, y, 0, y + length);
  gradient.addColorStop(0, `rgba(${color},0)`);
  gradient.addColorStop(0.6, `rgba(${color},${alpha * 0.5})`);
  gradient.addColorStop(0.95, `rgba(${color},${alpha})`);
  gradient.addColorStop(1, `rgba(${color},${alpha * 0.3})`);
  context.fillStyle = gradient;
  // Thin at the tail and round at the head
  context.beginPath();
  context.moveTo(x, y);
  context.lineTo(x + thickness / 2, y + length - thickness / 2);
  context.arc(x, y + length - thickness / 2, thickness / 2, 0, Math.PI);
  context.closePath();
  context.fill();
}

/** Water thrown up from the middle of the lower edge */
export function drawSplash(isDark: boolean) {
  const [canvas, context] = createCanvas(SPLASH_WIDTH, SPLASH_HEIGHT);
  const color = isDark ? '228,238,250' : DARK_COLOR;
  const centerX = SPLASH_WIDTH / 2;
  const floor = SPLASH_HEIGHT - 1.5;

  context.strokeStyle = `rgba(${color},0.5)`;
  context.lineWidth = 0.9;
  context.beginPath();
  context.ellipse(centerX, floor, random(6, 9), random(2.2, 3.4), 0, Math.PI, Math.PI * 2);
  context.stroke();

  context.lineCap = 'round';
  const count = Math.round(random(5, 8));
  for (let i = 0; i < count; i++) {
    const angle = -1.25 + 2.5 * (i + random(0.15, 0.85)) / count;
    const distance = random(7, 22);
    const x = centerX + Math.sin(angle) * distance;
    const y = floor - Math.cos(angle) * distance * 1.1;
    const size = random(1.1, 2.7);
    const tail = random(1, 3.4);
    context.strokeStyle = `rgba(${color},${random(0.55, 0.95)})`;
    context.lineWidth = size;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x - Math.sin(angle) * tail, y + Math.cos(angle) * tail);
    context.stroke();
  }
  return toUrl(canvas);
}

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width * PIXELS;
  canvas.height = height * PIXELS;
  const context = canvas.getContext('2d')!;
  context.scale(PIXELS, PIXELS);
  return [canvas, context];
}

function toUrl(canvas: HTMLCanvasElement) {
  return new Promise<string>((resolve) => {
    canvas.toBlob((blob) => {
      // Safari holds the memory of a canvas until it is emptied
      canvas.width = 0;
      canvas.height = 0;
      resolve(blob ? URL.createObjectURL(blob) : '');
    });
  });
}
