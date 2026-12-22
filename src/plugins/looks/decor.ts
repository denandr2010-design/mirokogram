// Decorations that lie over an avatar. The drawing is 160 units wide, and the avatar is the circle of 100 in its middle

type Drawing = [key: string, label: string, draw: () => string];

const HALO = 'cx="58" cy="37" rx="42" ry="13" transform="rotate(-24 58 37)" fill="none"';
const PETAL = 'M0 0C-5 -4 -5 -10 0 -12C5 -10 5 -4 0 0Z';
const SPARK = 'M0 -9C1 -2 2 -1 9 0C2 1 1 2 0 9C-1 2 -2 1 -9 0C-2 -1 -1 -2 0 -9Z';
const HEART = 'M0 8C-12 -1 -8 -9 -3.5 -8C-1.5 -7.6 0 -5.5 0 -4C0 -5.5 1.5 -7.6 3.5 -8C8 -9 12 -1 0 8Z';
const STAR = 'M0 -9L2.6 -3.2L9 -2.6L4.2 1.7L5.6 8L0 4.7L-5.6 8L-4.2 1.7L-9 -2.6L-2.6 -3.2Z';
const BOLT = 'M3 -12L-7 2L-1 2L-4 12L7 -3L1 -3Z';
const LEAF = 'M0 9C-8 4 -8 -5 0 -11C8 -5 8 4 0 9Z';

function mirror(drawing: string) {
  return `${drawing}<g transform="matrix(-1 0 0 1 160 0)">${drawing}</g>`;
}

// A tube of light: a white core with the color fading around it
function neon(shape: string, color: string, width = 5) {
  const lines = [[width * 3.4, 0.12], [width * 2.3, 0.2], [width * 1.5, 0.45], [width, 1]].map(([size, opacity]) => (
    `<g stroke="${color}" stroke-width="${size}" opacity="${opacity}">${shape}</g>`)).join('');
  return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${lines}
    <g stroke="#fff" stroke-width="${width * 0.42}">${shape}</g></g>`;
}

function gradient(id: string, colors: string[], attributes = 'x1="0" y1="0" x2="0" y2="1"') {
  return `<linearGradient id="${id}" ${attributes}>${colors.map((color, index) => (
    `<stop offset="${index / (colors.length - 1)}" stop-color="${color}"/>`)).join('')}</linearGradient>`;
}

function scatter(places: number[][], draw: (index: number) => string) {
  return places.map(([x, y, scale, angle = 0], index) => (
    `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">${draw(index)}</g>`)).join('');
}

// Places on a circle around the avatar
function around(count: number, radius: number, getScale: (index: number) => number, isTurned?: boolean, shift = 0) {
  return Array.from({ length: count }, (_, index) => {
    const angle = shift + index * 360 / count;
    const radian = angle * Math.PI / 180;
    return [
      round(80 + radius * Math.sin(radian)), round(80 - radius * Math.cos(radian)), getScale(index),
      isTurned ? round(angle) : 0,
    ];
  });
}

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function drawFlower(color: string, edge: string) {
  return `${[0, 72, 144, 216, 288].map((angle) => (
    `<path d="${PETAL}" transform="rotate(${angle})" fill="${color}" stroke="${edge}" stroke-width="0.8"/>`)).join('')}
    <circle r="2.4" fill="#ffd75e"/>`;
}

function drawSnowflake() {
  return `<g stroke="#e8f7ff" stroke-width="1.7" stroke-linecap="round">${[0, 60, 120].map((angle) => (
    `<path d="M0 -9V9M-3 -7L0 -4.5L3 -7M-3 7L0 4.5L3 7" transform="rotate(${angle})" fill="none"/>`)).join('')}</g>`;
}

function drawFlames(outer: string[], inner: string[]) {
  const flame = 'M-11 6C-15 -6 -5 -10 -7 -24C3 -18 4 -11 5 -8C8 -10 8 -14 7 -17C15 -8 14 3 9 7Z';
  const places = around(14, 53, (index) => [0.95, 0.68, 0.82][index % 3], true);
  return `<defs>${gradient('o', outer)}${gradient('i', inner)}</defs>
    ${scatter(places, () => `<path d="${flame}" fill="url(#o)"/>`)}
    ${scatter(around(14, 50, (index) => [0.6, 0.42, 0.5][index % 3], true),
      () => `<path d="${flame}" fill="url(#i)"/>`)}`;
}

const GROUPS: [title: string, drawings: Drawing[]][] = [
  ['На голову', [
    ['halo', 'Нимб', () => `<ellipse ${HALO} stroke="#fff" stroke-width="18" opacity="0.14"/><ellipse ${HALO}
      stroke="#fff" stroke-width="12" opacity="0.25"/><ellipse ${HALO} stroke="#fff" stroke-width="6"/>`],
    ['goldHalo', 'Золотой нимб', () => `<defs>${gradient('g', ['#fff3b0', '#ffc93c', '#f08c00'])}</defs>
      <ellipse ${HALO} stroke="#ffc400" stroke-width="18" opacity="0.18"/><ellipse ${HALO} stroke="#ffc400"
      stroke-width="12" opacity="0.3"/><ellipse ${HALO} stroke="url(#g)" stroke-width="7"/><ellipse ${HALO}
      stroke="#fffbe0" stroke-width="1.6"/>`],
    ['neonHalo', 'Неоновый нимб', () => neon('<ellipse cx="58" cy="35" rx="44" ry="12.5" '
      + 'transform="rotate(-24 58 35)"/>', '#ff4fa3', 6)],
    ['blueHalo', 'Ледяной нимб', () => neon('<ellipse cx="58" cy="35" rx="44" ry="12.5" '
      + 'transform="rotate(-24 58 35)"/>', '#3ec6ff', 6)],
    ['brokenHalo', 'Разбитый нимб', () => `${neon('<path d="M20 53C14 45 32 30 52 24M62 21C80 16 98 17 97 24C96 29 88 '
      + '36 78 41M68 45C52 52 36 56 28 56"/>', '#b06bff', 5)}
      ${scatter([[57, 17, 0.5, 20], [73, 50, 0.45, 60], [16, 62, 0.4, 10]],
        () => `<path d="M-5 -4L5 -6L3 6Z" fill="#fff"/>`)}`],
    ['spikyHalo', 'Терновый нимб', () => neon(`<g transform="translate(80 32) scale(1 0.36)"><circle r="40"/>${
      Array.from({ length: 12 }, (_, index) => `<path d="M0 -40V-56" transform="rotate(${index * 30})"/>`).join('')
    }</g>`, '#ff2d46', 4)],
    ['crown', 'Корона', () => `<defs>${gradient('g', ['#fff0a0', '#ffc83d', '#e08a00'])}</defs>
      <path d="M46 43L38 12L61 27L80 3L99 27L122 12L114 43Q80 33 46 43Z" fill="url(#g)" stroke="#b86f00"
      stroke-width="2" stroke-linejoin="round"/><path d="M46 43Q80 33 114 43L113 49Q80 39 47 49Z" fill="#e08a00"
      stroke="#b86f00" stroke-width="1.6"/><path d="M50 37L45 19L62 30Z" fill="#fff" opacity="0.35"/>
      <circle cx="38" cy="11" r="4.2" fill="#ff5fa8"/><circle cx="80" cy="3.6" r="4.6" fill="#7fd8ff"/><circle
      cx="122" cy="11" r="4.2" fill="#ff5fa8"/><path d="M80 20L85.5 28L80 36L74.5 28Z" fill="#e0345c"/><path d="M80
      20L85.5 28H74.5Z" fill="#ff8fab"/><circle cx="61" cy="35" r="3" fill="#5b8cff"/><circle cx="99" cy="35" r="3"
      fill="#5b8cff"/>`],
    ['iceCrown', 'Ледяная корона', () => `<defs>${gradient('g', ['#ffffff', '#9fe3ff', '#3a8dff'])}</defs>
      <g fill="url(#g)" stroke="#e9f9ff" stroke-width="1.4" stroke-linejoin="round"><path d="M42 47L34 20L50 40Z"/>
      <path d="M50 43L48 8L64 38Z"/><path d="M64 39L80 -2L96 39Q80 34 64 39Z"/><path d="M110 43L112 8L96 38Z"/>
      <path d="M118 47L126 20L110 40Z"/><path d="M41 49Q80 32 119 49L117 54Q80 38 43 54Z"/></g>
      <path d="M80 4L73 34H80Z" fill="#fff" opacity="0.6"/>`],
    ['flowerCrown', 'Венок', () => `<path d="M34 54Q46 24 80 24T126 54" fill="none" stroke="#4d9a4a" stroke-width="4"
      stroke-linecap="round"/>${scatter(
        [[40, 36, 0.7, -50], [60, 21, 0.7, -10], [100, 21, 0.7, 20], [121, 37, 0.7, 60]],
        () => `<path d="${LEAF}" fill="#66bb5f"/>`)}
      ${scatter([[34, 50, 1], [50, 33, 1.2], [70, 24, 1], [91, 24, 1.2], [111, 34, 1], [126, 51, 1.1]],
        (index) => drawFlower(
          ['#ffffff', '#ffb3d1', '#ffd1a8'][index % 3], ['#d8d8e8', '#ff7fb0', '#ff9d4d'][index % 3],
        ))}`],
    ['horns', 'Рожки', () => `<defs>${gradient('g', ['#ffb199', '#e02433', '#7a0a18'])}</defs>${mirror(`
      <path d="M42 53C26 43 21 24 31 5C37 20 49 26 63 33Z" fill="url(#g)"/><path d="M33 22C33 32 38 41 46 47"
      stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity="0.45" fill="none"/>`)}`],
    ['neonHorns', 'Неоновые рожки', () => neon(mirror(
      '<path d="M42 52C27 42 22 24 31 6C37 20 49 26 62 33"/>'), '#ff2d55', 4)],
    ['bigHorns', 'Рога демона', () => `<defs>${gradient('g', ['#f3e3c8', '#7a5a48', '#2a1a1e'])}</defs>${mirror(`
      <path d="M45 50C20 50 2 30 10 6C15 22 28 26 40 24C50 23 58 26 62 34Z" fill="url(#g)"/><path d="M13 23L20 19M20
      33L26 26M30 41L34 29M41 45L44 30" stroke="#1d1013" stroke-width="1.8" opacity="0.5"/>`)}`],
    ['antlers', 'Оленьи рога', () => `<g fill="none" stroke="#8a5a34" stroke-width="5.5" stroke-linecap="round"
      stroke-linejoin="round">${mirror('<path d="M60 36C48 26 38 20 30 4M44 22C36 24 26 22 18 16M36 13C38 8 42 3 47 1"/>')}
      </g><g fill="none" stroke="#c99362" stroke-width="1.8" stroke-linecap="round">${mirror(
        '<path d="M58 33C48 25 39 19 32 7"/>')}</g>`],
    ['ears', 'Кошачьи ушки', () => `<defs>${gradient('g', ['#5d4470', '#2c1f36'])}${
      gradient('p', ['#ffc4dc', '#ff86b5'])}</defs>${mirror(`<path d="M33 60C26 38 26 18 32 5C46 11 61 22 70 32Z"
      fill="url(#g)"/><path d="M38 47C34 34 34 23 37 15C46 20 54 26 60 32Z" fill="url(#p)"/><path d="M40 44C39 38 39
      33 40 28" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity="0.6" fill="none"/>`)}`],
    ['foxEars', 'Лисьи ушки', () => `<defs>${gradient('g', ['#3a2320', '#ff8a3d', '#e65c12'])}</defs>${mirror(`
      <path d="M32 62C22 38 20 14 25 -1C44 8 62 20 71 32Z" fill="url(#g)"/><path d="M37 49C31 34 29 22 31 12C44 19 54
      26 61 33Z" fill="#fff0df"/>`)}`],
    ['bunnyEars', 'Ушки зайки', () => `<defs>${gradient('g', ['#ffffff', '#e3dff0'])}</defs>${mirror(`
      <g transform="rotate(-12 60 36)"><path d="M48 40C36 14 38 -14 50 -16C62 -14 66 14 62 36Z" fill="url(#g)"
      stroke="#cbc5de" stroke-width="1.2"/><path d="M52 34C45 14 46 -5 51 -7C57 -5 60 14 57 33Z" fill="#ffb3cf"/>
      </g>`)}`],
    ['santa', 'Новый год', () => `<defs>${gradient('g', ['#ff5964', '#d11f35', '#970f22'])}</defs>
      <path d="M34 46C42 16 74 2 108 8C128 12 140 28 142 50C130 38 122 34 114 34L120 44Z" fill="url(#g)"/>
      <path d="M108 8C122 12 132 24 136 40C128 32 120 30 114 34Z" fill="#8a0d1f" opacity="0.6"/>
      <rect x="26" y="35" width="104" height="18" rx="9" fill="#fff" transform="rotate(-3 78 44)"/>
      <rect x="32" y="45" width="92" height="5" rx="2.5" fill="#dfe6f2" transform="rotate(-3 78 44)"/>
      <circle cx="142" cy="54" r="11" fill="#fff"/><circle cx="145" cy="57" r="6" fill="#dfe6f2"/>`],
    ['witchHat', 'Шляпа ведьмы', () => `<defs>${gradient('g', ['#6b4aa8', '#2a1846'])}</defs>
      <path d="M50 38C56 18 66 2 92 -8C88 2 96 8 102 12C94 14 100 26 112 38Z" fill="url(#g)"/>
      <ellipse cx="80" cy="42" rx="58" ry="11" fill="#2a1846"/><ellipse cx="80" cy="39" rx="55" ry="8.5"
      fill="#4a3080"/><path d="M50 38Q80 46 112 38L108 28Q80 35 54 27Z" fill="#ff8a1f"/><rect x="74" y="28" width="13"
      height="13" rx="2" fill="none" stroke="#ffe08a" stroke-width="2.6"/>`],
    ['topHat', 'Цилиндр', () => `<defs>${gradient('g', ['#55555f', '#1b1b22'])}</defs><g transform="rotate(-10 80 30)">
      <path d="M50 38L46 -4Q80 -12 114 -4L110 38Z" fill="url(#g)"/><ellipse cx="80" cy="-5" rx="34" ry="5.5"
      fill="#6d6d79"/><path d="M50 38Q80 45 110 38L109 26Q80 33 51 26Z" fill="#d42a48"/><ellipse cx="80" cy="39"
      rx="52" ry="8" fill="#1b1b22"/><path d="M50 38Q80 45 110 38L110 34Q80 41 50 34Z" fill="#a31d36"/></g>`],
    ['partyHat', 'Колпак', () => `<defs>${gradient('g', ['#ff6ec7', '#7b5bff'], 'x1="0" y1="0" x2="1" y2="1"')}</defs>
      <g transform="rotate(14 92 24)"><path d="M62 38L90 -10L118 38Q90 46 62 38Z" fill="url(#g)"/><g fill="#fff"
      opacity="0.9"><circle cx="90" cy="8" r="3"/><circle cx="80" cy="24" r="3"/><circle cx="99" cy="22" r="3"/>
      <circle cx="89" cy="36" r="3"/><circle cx="108" cy="36" r="2.6"/></g>${scatter([[90, -11, 1]],
        () => `<path d="${STAR}" fill="#ffd84d"/>`)}</g>`],
    ['headphones', 'Наушники', () => `<defs>${gradient('g', ['#c7b2ff', '#6a50f0'])}</defs><path d="M27 74C27 38 50 21
      80 21C110 21 133 38 133 74" fill="none" stroke="#5038d0" stroke-width="10" stroke-linecap="round"/><path d="M31
      66C33 40 54 26 80 26" fill="none" stroke="#c7b2ff" stroke-width="2.6" stroke-linecap="round" opacity="0.8"/>
      ${mirror(`<rect x="17" y="62" width="21" height="38" rx="10" fill="url(#g)"/><rect x="33" y="65" width="8"
      height="32" rx="4" fill="#2d2170"/><rect x="21" y="68" width="4.5" height="24" rx="2.2" fill="#fff"
      opacity="0.6"/>`)}`],
    ['catHeadphones', 'Кошачьи наушники', () => `<defs>${gradient('g', ['#ffd3e6', '#ff6fa9'])}</defs>${mirror(`
      <path d="M38 40L38 9L64 24Z" fill="#ff6fa9" stroke="#ff6fa9" stroke-width="5" stroke-linejoin="round"/><path
      d="M43 32L42 16L56 24Z" fill="#fff"/>`)}<path d="M27 74C27 38 50 21 80 21C110 21 133 38 133 74" fill="none"
      stroke="#ff8fbd" stroke-width="10" stroke-linecap="round"/>${mirror(`<rect x="16" y="62" width="22" height="38"
      rx="11" fill="url(#g)"/><rect x="33" y="65" width="8" height="32" rx="4" fill="#8a3560"/><path d="${HEART}"
      transform="translate(25 81) scale(0.8)" fill="#fff"/>`)}`],
    ['bow', 'Бантик', () => `<defs>${gradient('g', ['#ff9cc4', '#ff3d81'])}</defs><g transform="translate(112 34)
      rotate(24)"><path d="M0 0C-12 -18 -30 -18 -30 -4C-30 12 -14 14 0 0C12 -18 30 -18 30 -4C30 12 14 14 0 0Z"
      fill="url(#g)"/><path d="M0 0L-10 22L-3 19L0 26L3 19L10 22Z" fill="#e02a6b"/><path d="M-6 -3C-14 -9 -20 -10 -24
      -7M6 -3C14 -9 20 -10 24 -7" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.7"/>
      <circle r="6" fill="#ff6fa3"/></g>`],
    ['sprout', 'Росток', () => `<path d="M80 33C80 24 79 17 80 10" stroke="#3f9b45" stroke-width="4" fill="none"
      stroke-linecap="round"/><path d="M80 14C66 16 54 8 54 -4C70 -6 80 2 80 14Z" fill="#6fd36a"/><path d="M80 12C92 14
      106 6 106 -6C90 -8 80 0 80 12Z" fill="#4fb84f"/><path d="M78 12C72 8 66 3 60 0M82 10C88 7 94 2 100 -2"
      stroke="#d6ffd0" stroke-width="1.6" fill="none" stroke-linecap="round"/>`],
  ]],
  ['Крылья', [
    ['wings', 'Крылья ангела', () => `<defs>${gradient('g', ['#ffffff', '#cfdcff'])}</defs>${mirror(`
      <g fill="url(#g)" stroke="#b9c8f2" stroke-width="1.3" stroke-linejoin="round"><path d="M35 72C18 66 4 48 -4 24C-6
      46 0 60 8 68C0 68 -6 64 -9 60C-6 76 4 84 14 86C8 89 2 89 -2 87C6 99 24 101 35 92Z"/><path d="M35 78C24 74 14 64 8
      50M35 86C28 85 20 80 14 74" fill="none"/></g>`)}`],
    ['demonWings', 'Крылья демона', () => `<defs>${gradient('g', ['#8c1c3a', '#22060f'])}</defs>${mirror(`
      <path d="M36 78C26 52 10 36 -8 26C-4 36 -4 42 -8 50C-2 50 2 54 2 64C8 62 14 66 16 76C22 74 28 80 34 94Z"
      fill="url(#g)" stroke="#ff3b62" stroke-width="1.5" stroke-linejoin="round"/><path d="M35 78C22 60 8 48 -7 49M35
      82C26 72 16 64 3 63" fill="none" stroke="#ff3b62" stroke-width="1.3" opacity="0.8"/>`)}`],
    ['neonWings', 'Неоновые крылья', () => neon(mirror('<path d="M34 74C18 68 4 50 -2 28C-4 48 2 62 10 70M34 82C22 82 '
      + '10 76 2 66C4 80 14 90 26 90M34 90C30 96 22 98 14 96"/>'), '#7a6bff', 3.4)],
    ['butterfly', 'Бабочка', () => `<defs>${gradient('g', ['#7ff0ff', '#5b7bff', '#b05bff'])}</defs>${mirror(`
      <path d="M38 78C24 40 4 26 -6 36C-12 54 8 78 38 80Z" fill="url(#g)" opacity="0.92"/><path d="M38 82C14 84 2 98 8
      112C20 122 36 104 40 86Z" fill="url(#g)" opacity="0.8"/><g fill="#fff" opacity="0.75"><circle cx="4" cy="45"
      r="4"/><circle cx="14" cy="56" r="2.6"/><circle cx="16" cy="104" r="3"/></g><path d="M37 79C24 62 12 50 0 42"
      stroke="#fff" stroke-width="1.4" opacity="0.6" fill="none"/>`)}`],
  ]],
  ['Вокруг', [
    ['sakura', 'Сакура', () => scatter([
      [38, 42, 1.3], [58, 27, 0.95], [28, 63, 0.85], [122, 118, 1.3], [104, 133, 0.95], [132, 97, 0.85],
      [20, 44, 0.45, 40], [140, 116, 0.45, 80], [74, 18, 0.45, 10],
    ], (index) => (index < 6 ? drawFlower('#ffb3d1', '#ff7fb0') : `<path d="${PETAL}" fill="#ffc9de"/>`))],
    ['roses', 'Розы', () => `${scatter([[24, 100, 1, -70], [52, 134, 1, 200], [136, 60, 1, 70], [110, 28, 1, 10]],
      () => `<path d="${LEAF}" fill="#3f8f4a"/>`)}${scatter([
      [32, 114, 1.25], [46, 126, 0.95], [24, 96, 0.8], [128, 46, 1.25], [116, 32, 0.95], [137, 64, 0.8],
    ], () => `<circle r="9.5" fill="#c4153c"/><path d="M-8 -2C-6 -9 6 -9 8 -1C6 7 -6 7 -7 1C-5 -5 4 -6 5 0C4 4 -3 4 -3
        1" fill="none" stroke="#ff7f98" stroke-width="1.7" stroke-linecap="round"/>`)}`],
    ['laurel', 'Лавр', () => `<defs>${gradient('g', ['#ffe9a0', '#d99a12'])}</defs>${mirror(scatter(
      Array.from({ length: 8 }, (_, index) => {
        const angle = 195 + index * 17;
        const radian = angle * Math.PI / 180;
        return [round(80 + 57 * Math.sin(radian)), round(80 - 57 * Math.cos(radian)), 0.95,
          angle + (index % 2 ? 25 : -30)];
      }), () => `<path d="${LEAF}" fill="url(#g)" stroke="#a87208" stroke-width="0.8"/>`,
    ))}`],
    ['sparks', 'Искры', () => scatter([
      [30, 44, 1.3], [48, 24, 0.7], [128, 52, 0.9], [124, 116, 1.3], [36, 120, 0.8], [106, 26, 0.6], [22, 82, 0.5],
      [140, 86, 0.6],
    ], () => `<circle r="9" fill="#ffd75e" opacity="0.18"/><path d="${SPARK}" fill="#fff9da" stroke="#ffd75e"
      stroke-width="1"/>`)],
    ['stars', 'Звёзды', () => scatter(around(10, 60, (index) => [1.05, 0.6, 0.8][index % 3], false, 12),
      (index) => `<path d="${STAR}" fill="${['#ffd84d', '#fff3b8', '#ffb02e'][index % 3]}" stroke="#e89200"
        stroke-width="0.7" stroke-linejoin="round" transform="rotate(${index * 23})"/>`)],
    ['hearts', 'Сердечки', () => scatter([
      [30, 46, 1.25, -20], [50, 25, 0.8, -8], [130, 50, 1, 18], [110, 27, 0.65, 10], [28, 116, 0.75, -14],
      [128, 114, 1.25, 16], [104, 134, 0.7, 6],
    ], (index) => `<path d="${HEART}" fill="${index % 2 ? '#ff8ab5' : '#ff3d6e'}"/><path d="M-5.6 -3.4C-5.4 -5 -4.4
      -5.8 -3.2 -5.8" stroke="#fff" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.85"/>`)],
    ['brokenHearts', 'Разбитые сердца', () => scatter([
      [30, 46, 1.35, -20], [52, 24, 0.85, -8], [131, 52, 1.05, 18], [28, 116, 0.8, -14], [128, 114, 1.35, 16],
      [104, 134, 0.75, 6],
    ], () => `<path d="${HEART}" fill="#c3162f"/><path d="M0 -5L-3 -1L2 1.5L-1 7" stroke="#22060a" stroke-width="2.2"
      stroke-linejoin="round" fill="none"/>`)],
    ['snow', 'Снежинки', () => scatter([
      [30, 44, 1.3, 10], [50, 24, 0.75], [130, 50, 1, 20], [108, 26, 0.6], [26, 112, 0.85], [128, 116, 1.3, 14],
      [102, 136, 0.7],
    ], drawSnowflake)],
    ['bubbles', 'Пузыри', () => scatter([
      [30, 46, 1.4], [50, 26, 0.8], [22, 70, 0.6], [130, 112, 1.5], [112, 132, 0.8], [138, 86, 0.65], [120, 34, 0.9],
    ], () => `<circle r="8" fill="#8fe0ff" opacity="0.28"/><circle r="8" fill="none" stroke="#dff6ff"
      stroke-width="1.3"/><path d="M-5 -1C-5 -4 -3 -5.4 -1 -5.6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"
      fill="none"/>`)],
    ['leaves', 'Осень', () => scatter([
      [32, 48, 1.1, -40], [50, 26, 0.8, 10], [128, 52, 0.9, 70], [28, 110, 0.75, 130], [126, 116, 1.2, 150],
      [102, 134, 0.8, 200],
    ], (index) => `<path d="${LEAF}" fill="${['#ff8a2b', '#e2491f', '#ffc02e'][index % 3]}"/><path d="M0 13V-7M0 4L-4
      0M0 0L4 -4" stroke="#7a2c0c" stroke-width="1.2" fill="none" opacity="0.6"/>`)],
    ['bolts', 'Молнии', () => scatter([
      [28, 50, 1.3, 20], [50, 22, 0.8, 30], [134, 48, 1.05, -20], [26, 114, 0.8, -10], [132, 112, 1.3, 14],
    ], () => `<path d="${BOLT}" fill="none" stroke="#ffd000" stroke-width="6" opacity="0.28" stroke-linejoin="round"/>
      <path d="${BOLT}" fill="#ffe14d" stroke="#fff8c9" stroke-width="1.2" stroke-linejoin="round"/>`)],
    ['bats', 'Летучие мыши', () => scatter([
      [30, 40, 1.3, -14], [56, 18, 0.75, 6], [130, 46, 1, 14], [24, 110, 0.7, -6], [132, 116, 1.2, 10],
    ], () => `<path d="M0 -3L-2 -6L-3 -3C-8 -9 -14 -8 -16 -4C-12 -5 -11 -2 -11 1C-8 -2 -6 0 -5 3C-3 1 -1 2 0 6C1 2 3 1 5
      3C6 0 8 -2 11 1C11 -2 12 -5 16 -4C14 -8 8 -9 3 -3L2 -6Z" fill="#2b1838" stroke="#8d5bd0" stroke-width="0.9"/>`)],
    ['orbit', 'Планета', () => `<path d="M12 112C-10 94 60 40 128 28C160 24 156 44 140 58" fill="none" stroke="#ffcf87"
      stroke-width="5" stroke-linecap="round" opacity="0.95"/><path d="M12 112C22 120 60 112 100 90" fill="none"
      stroke="#ff9d5c" stroke-width="3" stroke-linecap="round" opacity="0.8"/><circle cx="133" cy="29" r="9"
      fill="#7f8cff"/><path d="M127 27C131 23 137 23 140 26" stroke="#cfd5ff" stroke-width="2" fill="none"
      stroke-linecap="round"/>${scatter([[24, 40, 0.55], [140, 100, 0.45], [40, 130, 0.4]],
        () => `<path d="${SPARK}" fill="#fff"/>`)}`],
    ['moon', 'Луна и облака', () => `<path d="M40 14C24 20 16 38 24 52C32 66 50 68 60 58C44 58 34 48 34 34C34 26 36 19
      40 14Z" fill="#ffe28a" stroke="#fff3c4" stroke-width="1.5"/>${scatter([[124, 122, 1], [40, 126, 0.75]], () => `
      <path d="M-24 8C-32 8 -32 -4 -22 -4C-22 -16 -4 -18 0 -8C8 -14 20 -8 18 0C28 0 28 8 20 8Z" fill="#fff"
      opacity="0.94"/>`)}${scatter([[60, 18, 0.5], [18, 74, 0.4]], () => `<path d="${SPARK}" fill="#fff3c4"/>`)}`],
  ]],
  ['Кольца', [
    ['fire', 'Огонь', () => drawFlames(['#ffb300', '#ff5a00', '#d41b00'], ['#fff6b8', '#ffd000', '#ff9100'])],
    ['blueFire', 'Синее пламя', () => drawFlames(['#7be8ff', '#2f7bff', '#3b1fd6'], ['#ffffff', '#b7f2ff', '#55bfff'])],
    ['ice', 'Лёд', () => `<defs>${gradient('g', ['#ffffff', '#8fdcff', '#3b8cff'])}</defs>${scatter(
      around(18, 55, (index) => [1, 0.62, 0.8][index % 3], true),
      () => '<path d="M-6 6L0 -16L6 6Z" fill="url(#g)" stroke="#eafaff" stroke-width="0.8"/>')}`],
    ['neonRing', 'Неоновый обруч', () => neon('<circle cx="80" cy="80" r="55"/>', '#ff3fb4', 4.5)],
    ['doubleRing', 'Двойной неон', () => `${neon('<path d="M80 22A58 58 0 1 1 34 45"/>', '#22d3ff', 3.6)}${
      neon('<path d="M80 134A54 54 0 1 1 122 114"/>', '#ff3fb4', 3.6)}`],
    ['glitch', 'Глитч', () => `<g fill="none" stroke-width="4"><circle cx="77" cy="80" r="54" stroke="#00f0ff"
      opacity="0.85" stroke-dasharray="90 8 40 14 60 6"/><circle cx="83" cy="80" r="54" stroke="#ff0055" opacity="0.85"
      stroke-dasharray="60 10 100 6 30 12"/></g><g><path d="M12 58H36V62H12ZM126 96H152V101H126Z" fill="#00f0ff"/>
      <path d="M18 66H34V69H18ZM122 104H144V107H122Z" fill="#ff0055"/><path d="M20 104H30V107H20ZM130 50H142V53H130Z"
      fill="#fff"/></g>`],
    ['blood', 'Потёки', () => `<defs>${gradient('g', ['#ff3048', '#8a0018'])}</defs><path d="M23 78A57 57 0 0 1 137
      78C137 92 131 94 130 82C129 74 124 72 123 62C122 54 116 56 116 66C116 74 109 73 109 60C108 42 98 38 96 44C94 54 86
      52 86 42C85 35 74 34 74 42C74 60 64 60 64 48C63 40 53 42 52 52C52 66 44 66 43 60C41 56 37 60 37 70C36 82 32 80 31
      88C30 100 23 98 23 78Z" fill="url(#g)"/><path d="M34 54A53 53 0 0 1 60 31" stroke="#fff" stroke-width="3"
      stroke-linecap="round" fill="none" opacity="0.5"/>`],
    ['chain', 'Цепь', () => scatter(around(16, 55, () => 1, true), (index) => (index % 2
      ? '<rect x="-7.5" y="-3" width="15" height="6" rx="3" fill="#8f96a3" stroke="#4d525c" stroke-width="0.8"/>'
      : `<rect x="-11" y="-6" width="22" height="12" rx="6" fill="none" stroke="#4d525c" stroke-width="5.4"/><rect
        x="-11" y="-6" width="22" height="12" rx="6" fill="none" stroke="#d9dee7" stroke-width="3.6"/>`))],
    ['pixels', 'Пиксели', () => scatter(around(28, 56, (index) => [1, 0.6, 0.8][index % 3]), (index) => `<rect x="-4"
      y="-4" width="8" height="8" fill="${['#7cf7a0', '#21d07a', '#0a8f5a', '#d6ffe4'][index % 4]}"/>`)],
  ]],
  ['На лицо', [
    ['pixelGlasses', 'Пиксельные очки', () => `<path d="M34 66H126V74H120V82H114V90H92V82H86V74H76V82H70V90H48V82H42V74H34Z"
      fill="#111"/><path d="M48 74H54V80H60V86H54V80H48ZM92 74H98V80H104V86H98V80H92Z" fill="#fff"/>`],
    ['sunglasses', 'Тёмные очки', () => `<defs>${gradient('g', ['#4b3b7a', '#12101c'])}</defs><path d="M30 66Q55 60 76
      67Q80 65 84 67Q105 60 130 66L127 74Q124 94 106 94Q90 94 86 76Q80 71 74 76Q70 94 54 94Q36 94 33 74Z"
      fill="url(#g)" stroke="#000" stroke-width="1.5"/><path d="M42 72L56 70L46 86ZM95 72L109 70L99 86Z" fill="#fff"
      opacity="0.4"/>`],
    ['heartGlasses', 'Очки-сердца', () => `<defs>${gradient('g', ['#ff9cc7', '#ff2e78'])}</defs><path d="M70 74Q80 68 90
      74" stroke="#c4135a" stroke-width="4" fill="none"/>${scatter([[56, 78, 2.5], [104, 78, 2.5]], () => `
      <path d="${HEART}" fill="url(#g)" stroke="#c4135a" stroke-width="1.2" opacity="0.92"/><path d="M-5.6 -2.6C-5.4 -5
      -4.4 -5.8 -3.2 -5.8" stroke="#fff" stroke-width="1.3" stroke-linecap="round" fill="none"/>`)}`],
    ['blush', 'Румянец', () => mirror(`<ellipse cx="51" cy="93" rx="12" ry="7" fill="#ff5f8f" opacity="0.5"/><path
      d="M45 96L49 89M51 97L55 90M57 97L61 90" stroke="#ff2e68" stroke-width="1.8" stroke-linecap="round"/>`)],
    ['whiskers', 'Усики', () => `${mirror(`<path d="M54 90L26 84M54 95L24 97M54 100L28 109" stroke="#fff" stroke-width="3"
      stroke-linecap="round"/><path d="M54 90L26 84M54 95L24 97M54 100L28 109" stroke="#2b2333" stroke-width="1.5"
      stroke-linecap="round"/>`)}<path d="M74 88Q80 85 86 88Q84 94 80 95Q76 94 74 88Z" fill="#ff7fa8"/>`],
    ['cracks', 'Трещины', () => `<g fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="M112 41L102
      54L106 62L94 72M102 54L90 52M106 62L118 70L116 80M44 116L54 106L52 98L62 92M54 106L66 110" stroke="#12080c"
      stroke-width="3.4"/><path d="M112 41L102 54L106 62L94 72M102 54L90 52M106 62L118 70L116 80M44 116L54 106L52 98L62
      92M54 106L66 110" stroke="#ff3b52" stroke-width="1.4"/></g>`],
  ]],
];

export const DECOR_GROUPS: [title: string, options: [value: string, label: string][]][] = GROUPS.map(
  ([title, drawings]) => [title, drawings.map(([key, label]) => [key, label])],
);
export const DECOR_OPTIONS = DECOR_GROUPS.flatMap(([, options]) => options);

const DRAWINGS = new Map(GROUPS.flatMap(([, drawings]) => drawings.map(([key, , draw]) => [key, draw])));
const images = new Map<string, string>();

export function getDecorImage(key: string) {
  const draw = DRAWINGS.get(key);
  if (!draw) return undefined;
  let image = images.get(key);
  if (!image) {
    // Wings and tall hats stand out of the box, so the picture is a little wider than the drawing
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-24 -24 208 208">${
      draw().replace(/\s+/g, ' ')}</svg>`;
    image = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    images.set(key, image);
  }
  return image;
}
