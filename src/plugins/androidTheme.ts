import { getFeatureText, getIsFeatureOn } from './features';

// Android plugins paint their windows with the colors of the app, asked by name. They get the ones on the screen,
// as signed numbers with the opacity in front.

export type AndroidTheme = Record<string, number | boolean>;

const VARIABLES: Record<string, string> = {
  background: '--color-background',
  secondaryBackground: '--color-background-secondary',
  text: '--color-text',
  secondaryText: '--color-text-secondary',
  accent: '--color-primary',
  divider: '--color-borders',
  red: '--color-error',
};

let context: CanvasRenderingContext2D | undefined;
let cacheKey: string | undefined;
let cached: AndroidTheme = {};

function toAndroidColor(value: string) {
  context ||= document.createElement('canvas').getContext('2d')!;
  context.fillStyle = '#000';
  context.fillStyle = value;
  // Reads back as #rrggbb, or as rgba() when it is see-through
  const color = String(context.fillStyle);
  if (color.startsWith('#')) return parseInt(color.slice(1), 16) + 0xff000000 - 2 ** 32;
  const [red, green, blue, alpha] = color.match(/[\d.]+/g)!.map(Number);

  return (Math.round(alpha * 255) << 24) | (red << 16) | (green << 8) | blue;
}

/** Returns the same object while nothing has changed */
export function getAndroidTheme() {
  const isDark = document.documentElement.classList.contains('theme-dark');
  const styles = getComputedStyle(document.body);
  const values = Object.entries(VARIABLES).map(([key, name]) => [key, styles.getPropertyValue(name).trim()]);
  const key = [isDark, getFeatureText('accent'), getIsFeatureOn('amoled'), ...values.flat()].join();
  if (key === cacheKey) return cached;
  cacheKey = key;
  cached = {
    isDark, ...Object.fromEntries(values.filter(([, value]) => value).map(([name, value]) => (
      [name, toAndroidColor(value)]
    ))),
  };
  return cached;
}
