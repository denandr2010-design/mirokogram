// What falls over the background of a profile: a pattern that repeats itself and only moves

const HEART = 'M0 8C-12 -1 -8 -9 -3.5 -8C-1.5 -7.6 0 -5.5 0 -4C0 -5.5 1.5 -7.6 3.5 -8C8 -9 12 -1 0 8Z';
const PETAL = 'M0 9C-7 4 -7 -5 0 -10C7 -5 7 4 0 9Z';
const STAR = 'M0 -9L2.6 -3.2L9 -2.6L4.2 1.7L5.6 8L0 4.7L-5.6 8L-4.2 1.7L-9 -2.6L-2.6 -3.2Z';
const SPARK = 'M0 -9C1 -2 2 -1 9 0C2 1 1 2 0 9C-1 2 -2 1 -9 0C-2 -1 -1 -2 0 -9Z';

const SIZE = 240;
const PLACES = [
  [30, 28, 0.9, 20], [150, 16, 0.55, -30], [206, 74, 1, 40], [84, 92, 0.6, -10], [36, 158, 1.05, -40],
  [140, 134, 0.8, 70], [216, 176, 0.5, 10], [104, 208, 0.95, 30], [178, 220, 0.65, -20],
];

const SHAPES: Record<string, string> = {
  snow: '<circle r="4" fill="#fff" opacity="0.9"/>',
  hearts: `<path d="${HEART}" fill="#ff4d7d" opacity="0.85"/>`,
  sakura: `<path d="${PETAL}" fill="#ffb3d1" opacity="0.9"/>`,
  stars: `<path d="${STAR}" fill="#ffd84d" opacity="0.85"/>`,
  bubbles: '<circle r="7" fill="#9fe6ff" fill-opacity="0.18" stroke="#dff6ff" stroke-width="1.2"/>',
  sparks: `<path d="${SPARK}" fill="#fff" opacity="0.9"/>`,
};

export function getEffectImage(key: string) {
  const shape = SHAPES[key];
  if (!shape) return undefined;
  const shapes = PLACES.map(([x, y, scale, angle]) => (
    `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">${shape}</g>`)).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">${shapes}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
