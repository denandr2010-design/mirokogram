import { requestMeasure, requestMutation } from '../../lib/fasterdom/fasterdom';
import {
  drawSplash, drawStreaks, PIXELS, SPLASH_HEIGHT, SPLASH_VARIANTS, SPLASH_WIDTH, STREAK_LAYERS,
} from './rainImages';

// Rain over the whole app. Ready pictures only move and fade, which the graphics chip does by itself: anything that is
// redrawn on each frame would take time from messages.

export type Weather = '' | 'snow' | 'rain' | 'storm';
export type RainPower = 'light' | 'normal' | 'heavy';
export type StormPace = 'rare' | 'normal' | 'often';
export type WeatherOptions = {
  weather: Weather;
  power: RainPower;
  /** Degrees from the vertical, to the right */
  slant: number;
  withSplashes: boolean;
  stormPace: StormPace;
  /** Fades away while nobody touches the screen */
  isResting: boolean;
};

type Images = { streaks: string[]; splashes: string[] };
type Surface = { left: number; right: number; top: number; radius: number };

const DENSITY: Record<RainPower, number> = { light: 0.38, normal: 1, heavy: 1.9 };
const SPLASHES_PER_BATCH: Record<RainPower, number> = { light: 4, normal: 11, heavy: 20 };
const FLASH_PAUSE: Record<StormPace, [min: number, max: number]> = {
  rare: [14000, 30000], normal: [6000, 15000], often: [2500, 7000],
};
const FIRST_FLASH_DELAY = 1500;
const BATCH_INTERVAL = 420;
const REBUILD_DELAY = 250;
const SPLASH_DURATION = 340;
const GUST_DEGREES = 2.5;
const GUST_DURATION = 5200;
const MIN_SURFACE_WIDTH = 30;
const GLOW_SIZE = 100;
const REST_DELAY = 30000;
const REST_CHECK_DELAY = 2000;
const FADE_DURATION = 1500;
const TOUCH_EVENTS = ['touchstart', 'pointerdown', 'pointermove', 'wheel', 'keydown'];
const FIXED_SURFACES = [
  '.ios-pill-button', '.LeftMainHeader .SearchInput', '#LeftColumn .TabList',
  '.ios-tab-bar:not(:has(> [data-stage]))', '.ios-tab-bar > [data-stage]',
  '.MiddleHeader .back-button', '.MiddleHeader .info', '.middle-column-footer .composer-wrapper',
  '.middle-column-footer .main-button',
  '.Modal.open .modal-dialog', '[role="dialog"]', '.Menu .bubble.open', '.Notification',
].join();
const MOVING_SURFACES = '.MessageList .message-content.has-solid-background';

let current: WeatherOptions | undefined;
let buildKey: string | undefined;
let root: HTMLElement | undefined;
let images: Images | undefined;
let splashes: HTMLElement[] = [];
let buildTimer: number | undefined;
let batchTimer: number | undefined;
let flashTimer: number | undefined;
let isListening = false;
let isScrolling = false;
let isIdle = false;
let touchedAt = 0;
let restTimer: number | undefined;

const random = (min: number, max: number) => min + Math.random() * (max - min);

export function applyWeather(options: WeatherOptions) {
  current = options;
  updateRest();
  if (options.weather !== 'rain' && options.weather !== 'storm') {
    buildKey = undefined;
    clear();
    return;
  }

  if (!isListening) {
    isListening = true;
    window.addEventListener('resize', rebuild);
    new MutationObserver(rebuild).observe(document.documentElement, { attributeFilter: ['class'] });
  }
  rebuild();
}

// Weather redraws the whole screen all the time, which is the most expensive thing for a battery here
function updateRest() {
  const isNeeded = Boolean(current?.weather && current.isResting);
  TOUCH_EVENTS.forEach((name) => {
    window[isNeeded ? 'addEventListener' : 'removeEventListener'](name, handleTouch, { passive: true, capture: true });
  });
  handleTouch();
  if (!isNeeded) {
    window.clearTimeout(restTimer);
    restTimer = undefined;
  }
}

function handleTouch() {
  touchedAt = Date.now();
  if (!isIdle && restTimer) return;
  if (isIdle) {
    isIdle = false;
    requestMutation(() => {
      document.body.classList.remove('mg-weather-gone');
      requestAnimationFrame(() => {
        document.body.classList.toggle('mg-weather-rest', isIdle);
      });
    });
  }
  scheduleRest(REST_DELAY);
}

function scheduleRest(delay: number) {
  window.clearTimeout(restTimer);
  restTimer = window.setTimeout(() => {
    const rest = REST_DELAY - (Date.now() - touchedAt);
    if (rest > 0) {
      scheduleRest(Math.max(rest, REST_CHECK_DELAY));
      return;
    }

    isIdle = true;
    requestMutation(() => document.body.classList.add('mg-weather-rest'));
    restTimer = window.setTimeout(() => {
      restTimer = undefined;
      if (isIdle) requestMutation(() => document.body.classList.toggle('mg-weather-gone', isIdle));
    }, FADE_DURATION);
  }, delay);
}

/** Messages move while they are scrolled, so drops fly past them */
export function setWeatherScrolling(newIsScrolling: boolean) {
  isScrolling = newIsScrolling;
}

function getIsDark() {
  return document.documentElement.classList.contains('theme-dark');
}

function rebuild() {
  if (current?.weather !== 'rain' && current?.weather !== 'storm') return;
  const { innerWidth: width, innerHeight: height } = window;
  // The keyboard changes the height all the time, and rain is higher than the screen anyway
  const key = JSON.stringify([current, getIsDark(), width, Math.ceil(height / 500)]);
  if (key === buildKey) return;
  buildKey = key;
  // A slider changes the options many times while it is being moved
  window.clearTimeout(buildTimer);
  buildTimer = window.setTimeout(() => {
    if (key === buildKey) void build(key);
  }, root ? REBUILD_DELAY : 0);
}

async function build(key: string) {
  const options = current!;
  const isDark = getIsDark();
  const [streaks, splashImages] = await Promise.all([
    Promise.all(STREAK_LAYERS.map((layer) => drawStreaks(layer, DENSITY[options.power], isDark))),
    Promise.all(Array.from({ length: SPLASH_VARIANTS }, () => drawSplash(isDark))),
  ]);
  const newImages = { streaks, splashes: splashImages };
  if (key !== buildKey) {
    freeImages(newImages);
    return;
  }

  clear();
  images = newImages;
  const newRoot = createRoot(options, newImages);
  root = newRoot;
  requestMutation(() => {
    if (root !== newRoot) return;
    document.body.appendChild(newRoot);
    startFalling(newRoot, options);
  });
  if (options.withSplashes) batchTimer = window.setInterval(startSplashes, BATCH_INTERVAL);
  if (options.weather === 'storm') scheduleFlash(FIRST_FLASH_DELAY);
}

function clear() {
  window.clearInterval(batchTimer);
  window.clearTimeout(flashTimer);
  splashes = [];
  const oldRoot = root;
  const oldImages = images;
  root = undefined;
  images = undefined;
  if (!oldRoot) return;
  requestMutation(() => {
    oldRoot.remove();
    if (oldImages) freeImages(oldImages);
  });
}

function freeImages({ streaks, splashes: splashImages }: Images) {
  [...streaks, ...splashImages].forEach((url) => URL.revokeObjectURL(url));
}

function createElement(className: string, parent: HTMLElement) {
  const element = document.createElement('div');
  element.className = className;
  parent.appendChild(element);
  return element;
}

function createRoot(options: WeatherOptions, { streaks, splashes: splashImages }: Images) {
  const newRoot = document.createElement('div');
  newRoot.className = options.weather === 'storm' ? 'mg-rain mg-storm' : 'mg-rain';
  newRoot.setAttribute('aria-hidden', 'true');

  if (options.weather === 'storm') {
    createElement('mg-flash', newRoot);
    createElement('mg-flash', newRoot);
  }

  const wind = createElement('mg-rain-wind', newRoot);
  const { innerWidth: width } = window;
  const height = Math.max(window.innerHeight, window.screen.height);
  // The turned layer has to cover the corners as well
  const angle = (Math.abs(options.slant) + GUST_DEGREES) * Math.PI / 180;
  const coveredWidth = width * Math.cos(angle) + height * Math.sin(angle);
  const coveredHeight = height * Math.cos(angle) + width * Math.sin(angle);
  // Layers are painted as sharp as the screen is, and pictures aren't that sharp: a smaller layer takes less memory
  const scale = Math.max(1, window.devicePixelRatio / PIXELS);

  STREAK_LAYERS.forEach((layer, index) => {
    const element = createElement('mg-rain-layer', wind);
    element.style.left = `${(width - coveredWidth) / 2}px`;
    element.style.top = `${(height - coveredHeight) / 2 - layer.height}px`;
    element.style.width = `${coveredWidth / scale}px`;
    element.style.height = `${(coveredHeight + layer.height) / scale}px`;
    element.style.backgroundImage = `url(${streaks[index]})`;
    element.style.backgroundSize = `${layer.width / scale}px ${layer.height / scale}px`;
    element.dataset.scale = String(scale);
  });

  if (options.withSplashes) {
    // Those of the previous batch may still be in the air
    splashes = Array.from({ length: SPLASHES_PER_BATCH[options.power] * 2 }, (_, index) => {
      const element = createElement('mg-splash', newRoot);
      element.style.width = `${SPLASH_WIDTH}px`;
      element.style.height = `${SPLASH_HEIGHT}px`;
      element.style.backgroundImage = `url(${splashImages[index % SPLASH_VARIANTS]})`;
      return element;
    });
  }
  return newRoot;
}

function startFalling(newRoot: HTMLElement, { slant }: WeatherOptions) {
  const isCalm = getIsCalm();
  newRoot.querySelector('.mg-rain-wind')!.animate([
    { transform: `rotate(${-slant - (isCalm ? 0 : GUST_DEGREES)}deg)` },
    { transform: `rotate(${-slant + (isCalm ? 0 : GUST_DEGREES)}deg)` },
  ], { duration: GUST_DURATION, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });

  newRoot.querySelectorAll<HTMLElement>('.mg-rain-layer').forEach((element, index) => {
    const { height, speed } = STREAK_LAYERS[index];
    const scale = `scale(${element.dataset.scale})`;
    element.animate([
      { transform: `translate3d(0, 0, 0) ${scale}` }, { transform: `translate3d(0, ${height}px, 0) ${scale}` },
    ], { duration: height / speed * 1000, iterations: Infinity });
  });
}

function getIsCalm() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function startSplashes() {
  if (document.hidden || isIdle) return;
  requestMeasure(() => {
    if (!root || !current) return;
    const surfaces = findSurfaces();
    const { innerWidth: width, innerHeight: height } = window;
    // The wider a surface is, the more drops fall on it
    const total = surfaces.reduce((sum, { left, right }) => sum + right - left, 0) + width;
    const batch = splashes.splice(0, splashes.length / 2);
    splashes.push(...batch);

    batch.forEach((element) => {
      let rest = Math.random() * total;
      const surface = surfaces.find(({ left, right }) => {
        rest -= right - left;
        return rest < 0;
      });
      const x = surface ? random(surface.left, surface.right) : random(0, width);
      if (x < 0 || x > width) return;
      animateSplash(element, x, surface ? getSurfaceY(surface, x) : height);
    });
  });
}

function animateSplash(element: HTMLElement, x: number, y: number) {
  const place = `translate3d(${x - SPLASH_WIDTH / 2}px, ${y - SPLASH_HEIGHT + 1}px, 0)`;
  const size = random(0.45, 0.95);
  const side = Math.random() < 0.5 ? -1 : 1;
  const transform = (widthPart: number, heightPart: number) => (
    `${place} scale(${side * size * widthPart}, ${size * heightPart})`
  );
  element.animate([
    { transform: transform(0.2, 0.15), opacity: 0.95, easing: 'cubic-bezier(0.1, 0.8, 0.4, 1)' },
    { transform: transform(0.8, 1), opacity: 0.9, offset: 0.45, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
    { transform: transform(1.15, 0.35), opacity: 0 },
  ], { duration: SPLASH_DURATION * random(0.8, 1.2), delay: Math.random() * BATCH_INTERVAL });
}

function findSurfaces() {
  const surfaces: Surface[] = [];
  const selector = isScrolling ? FIXED_SURFACES : `${FIXED_SURFACES},${MOVING_SURFACES}`;
  const dialog = [...document.querySelectorAll('[role="dialog"]')].pop();
  const dialogTop = dialog?.getBoundingClientRect().top;
  document.querySelectorAll<HTMLElement>(selector).forEach((element) => {
    const { left, right, top, width, height } = element.getBoundingClientRect();
    // Covered with a sheet
    if (dialogTop && top > dialogTop && !dialog.contains(element)) return;
    if (width < MIN_SURFACE_WIDTH || right <= 0 || left >= window.innerWidth || top <= 0
      || top >= window.innerHeight) return;
    const radius = parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
    surfaces.push({ left, right, top, radius: Math.min(radius, height / 2, width / 2) });
  });
  return surfaces;
}

function getSurfaceY({ left, right, top, radius }: Surface, x: number) {
  // The corners are round
  const inset = Math.max(0, radius - Math.min(x - left, right - x));
  return top + radius - Math.sqrt(Math.max(0, radius * radius - inset * inset));
}

function scheduleFlash(delay: number) {
  flashTimer = window.setTimeout(() => {
    if (!root || !current) return;
    if (!document.hidden && !isIdle) flash();
    scheduleFlash(random(...FLASH_PAUSE[current.stormPace]));
  }, delay);
}

// A lightning behind clouds blinks a few times. There are never more than three blinks: more in a second are harmful
function flash() {
  const { innerWidth: width, innerHeight: height } = window;
  const center = random(0.1, 0.9) * width;
  const power = random(0.65, 1);
  const isCalm = getIsCalm();
  const isTriple = Math.random() < 0.5;
  const first = random(0.45, 0.8);

  // The whole sky lights up faintly, and brightly where the lightning is
  root!.querySelectorAll('.mg-flash').forEach((element, index) => {
    const glowWidth = width * (index ? 1.5 : 3);
    const glowHeight = height * (index ? 0.6 : 1.3);
    const x = index ? center : width / 2 + (center - width / 2) * 0.4;
    const transform = `translate3d(${x - GLOW_SIZE / 2}px, ${-GLOW_SIZE / 2}px, 0) `
      + `scale(${glowWidth / GLOW_SIZE}, ${glowHeight / GLOW_SIZE})`;
    const light = power * (index ? 1 : 0.6);
    const keyframes = isCalm ? [[0, 0], [0.4, 0.45], [1, 0]] : [
      [0, 0], [0.03, first], [0.13, 0.08],
      ...(isTriple ? [[0.16, first * 0.7], [0.25, 0.05]] : []),
      [0.34, 0.05], [0.38, 1], [0.55, 0.38], [1, 0],
    ];
    element.animate(keyframes.map(([offset, opacity]) => ({ offset, opacity: opacity * light, transform })), {
      duration: isCalm ? 2000 : random(850, 1150),
    });
  });
}
