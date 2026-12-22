// Decorations that lie over an avatar. The drawing is 160 units wide, and the avatar is the circle of 100 in its middle

const HALO = 'cx="58" cy="37" rx="42" ry="13" transform="rotate(-24 58 37)" fill="none"';
const PETAL = 'M0 0C-5 -4 -5 -10 0 -12C5 -10 5 -4 0 0Z';
const SPARK = 'M0 -9C1 -2 2 -1 9 0C2 1 1 2 0 9C-1 2 -2 1 -9 0C-2 -1 -1 -2 0 -9Z';
const WING = `<path d="M36 74C22 70 8 56 2 40C2 62 8 74 16 80C8 80 4 78 0 74C4 90 14 96 22 96C18 98 14 98 10 97
  C18 108 30 106 36 98Z" fill="#fff" stroke="#c9d6f5" stroke-width="2"/><path d="M34 82C24 80 14 72 9 62M34 90C26 90
  18 87 12 83" fill="none" stroke="#c9d6f5" stroke-width="2" stroke-linecap="round"/>`;
const HORN = `<path d="M42 52C28 42 25 24 33 8C38 22 50 26 62 33Z" fill="#d3202f"/>
  <path d="M42 52C34 40 31 26 33 8C36 24 44 34 54 40Z" fill="#8d0f1d"/>`;
const EAR = `<path d="M34 58C28 38 28 20 33 8C46 14 60 24 68 33Z" fill="#3b2a45"/>
  <path d="M39 45C35 34 35 24 37 17C46 22 53 27 58 32Z" fill="#ff9ec4"/>`;
const CUP = '<rect x="20" y="66" width="16" height="32" rx="8" fill="#a98bff"/><rect x="24" y="70" width="5" '
  + 'height="24" rx="2.5" fill="#fff" opacity="0.6"/>';

const DRAWINGS: Record<string, string> = {
  halo: `<ellipse ${HALO} stroke="#fff" stroke-width="18" opacity="0.14"/><ellipse ${HALO} stroke="#fff"
    stroke-width="12" opacity="0.25"/><ellipse ${HALO} stroke="#fff" stroke-width="6"/>`,
  goldHalo: `<ellipse ${HALO} stroke="#ffc400" stroke-width="18" opacity="0.18"/><ellipse ${HALO} stroke="#ffc400"
    stroke-width="12" opacity="0.3"/><ellipse ${HALO} stroke="#ffe27a" stroke-width="6"/>`,
  horns: `${HORN}${mirror(HORN)}`,
  ears: `${EAR}${mirror(EAR)}`,
  crown: `<path d="M48 42L42 12L62 27L80 4L98 27L118 12L112 42Q80 33 48 42Z" fill="#ffc83d" stroke="#d18a00"
    stroke-width="2.5" stroke-linejoin="round"/><circle cx="42" cy="11" r="4" fill="#ff5fa8"/><circle cx="80" cy="4"
    r="4" fill="#7fd8ff"/><circle cx="118" cy="11" r="4" fill="#ff5fa8"/>
    <circle cx="80" cy="29" r="4.5" fill="#e0345c"/>
    <circle cx="62" cy="33" r="3" fill="#5b8cff"/><circle cx="98" cy="33" r="3" fill="#5b8cff"/>`,
  wings: `${WING}${mirror(WING)}`,
  santa: `<path d="M34 46C42 16 74 2 108 8C128 12 140 28 142 50C130 38 122 34 114 34L120 44Z" fill="#d92338"/>
    <path d="M108 8C122 12 132 24 136 40C128 32 120 30 114 34Z" fill="#a81526"/>
    <rect x="26" y="36" width="104" height="17" rx="8.5" fill="#fff" transform="rotate(-3 78 44)"/>
    <circle cx="142" cy="54" r="11" fill="#fff"/>`,
  headphones: `<path d="M27 74C27 40 50 23 80 23C110 23 133 40 133 74" fill="none" stroke="#6a50f0" stroke-width="8"
    stroke-linecap="round"/>${CUP}${mirror(CUP)}`,
  sakura: [[38, 42, 1.25], [58, 27, 0.95], [29, 62, 0.85], [122, 118, 1.25], [104, 132, 0.95], [131, 98, 0.85]]
    .map(([x, y, scale]) => `<g transform="translate(${x} ${y}) scale(${scale})">${
      [0, 72, 144, 216, 288].map((angle) => `<path d="${PETAL}" transform="rotate(${angle})" fill="#ffb3d1"
        stroke="#ff7fb0" stroke-width="0.8"/>`).join('')}<circle r="2.4" fill="#ffd75e"/></g>`).join(''),
  sparks: [[30, 44, 1.2], [48, 24, 0.7], [128, 52, 0.9], [124, 116, 1.2], [36, 120, 0.8], [106, 26, 0.6]]
    .map(([x, y, scale]) => `<g transform="translate(${x} ${y}) scale(${scale})"><path d="${SPARK}" fill="#fff6c9"
      stroke="#ffd75e" stroke-width="1"/></g>`).join(''),
};

export const DECOR_OPTIONS: [value: string, label: string][] = [
  ['', 'Нет'], ['halo', 'Нимб'], ['goldHalo', 'Золотой нимб'], ['horns', 'Рожки'], ['ears', 'Ушки'],
  ['wings', 'Крылья'],
  ['crown', 'Корона'], ['headphones', 'Наушники'], ['sakura', 'Сакура'], ['sparks', 'Искры'], ['santa', 'Новый год'],
  ['picture', 'Своё'],
];

export function getDecorImage(key: string) {
  const drawing = DRAWINGS[key];
  if (!drawing) return undefined;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">${drawing.replace(/\s+/g, ' ')}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function mirror(drawing: string) {
  return `<g transform="matrix(-1 0 0 1 160 0)">${drawing}</g>`;
}
