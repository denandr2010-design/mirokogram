import { EDITABLE_INPUT_ID } from '../config';

// Letters that appear and fall apart while typing, and a cursor that glides. Works on top of the real input: the text
// itself is never touched, only a letter that is still flying in is hidden through the Highlight API.

export type TypingEffectsSettings = {
  duration: number;
  blurRadius: number;
  slideDistance: number;
  startScale: number;
  startAngle: number;
  // Pieces a letter falls into when it is deleted or gathers from when it is typed, zero turns this off
  deleteParticles: number;
  assembleParticles: number;
  spoilerParticles: number;
  spoilerDuration: number;
  particleSpeed: number;
  particleSize: number;
  // Deleting more letters at once than this goes without particles
  massDeleteThreshold: number;
  withCursor: boolean;
  isCursorLiquid: boolean;
  cursorWidth: number;
  cursorSpeed: number;
  shouldSkipSpaces: boolean;
};

type FlyingLetter = {
  range: Range;
  element: HTMLElement;
  // Where the real letter stood when the flight began
  left: number;
  top: number;
  finish: NoneToVoidFunction;
};

type Particle = {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  color: string;
  size: number;
  start: number;
  duration: number;
  isGathering?: boolean;
  isSpoiler?: boolean;
};

export const DEFAULT_TYPING_EFFECTS: TypingEffectsSettings = {
  duration: 220,
  blurRadius: 0,
  slideDistance: 9,
  startScale: 0.6,
  startAngle: 0,
  deleteParticles: 0,
  assembleParticles: 0,
  spoilerParticles: 0,
  spoilerDuration: 0,
  particleSpeed: 50,
  particleSize: 50,
  massDeleteThreshold: 3,
  withCursor: false,
  isCursorLiquid: false,
  cursorWidth: 2,
  cursorSpeed: 25,
  shouldSkipSpaces: true,
};

const HIGHLIGHT_NAME = 'mg-typing';
const EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
// A letter outside the basic plane takes two units. Pasted texts and whole words from the keyboard appear at once
const MAX_ANIMATED_LETTERS = 2;
const CURSOR_CHECK_INTERVAL = 150;
const MOVE_THRESHOLD = 1;
const MAX_PARTICLES = 500;
const PARTICLE_DURATION = 650;

let settings: TypingEffectsSettings | undefined;
let layer: HTMLDivElement | undefined;
let canvas: HTMLCanvasElement | undefined;
let cursor: HTMLDivElement | undefined;
let previousText = '';
let deletedLetters: { rect: DOMRect; color: string }[] = [];
let particles: Particle[] = [];
let isDrawing = false;
let cursorX: number | undefined;
let cursorY: number | undefined;
let cursorTimer: number | undefined;
let inputObserver: MutationObserver | undefined;
let flyingLetters: FlyingLetter[] = [];

export function startTypingEffects(newSettings: TypingEffectsSettings) {
  const isRunning = Boolean(settings);
  settings = newSettings;
  document.body.classList.toggle('mg-typingCursor', settings.withCursor);
  if (!settings.withCursor) hideCursor();
  if (isRunning) return;
  document.addEventListener('beforeinput', handleBeforeInput, true);
  document.addEventListener('input', handleInput, true);
  document.addEventListener('focusin', handleFocus, true);
  document.addEventListener('focusout', hideCursor, true);
  document.addEventListener('selectionchange', moveCursor);
  window.visualViewport?.addEventListener('resize', landLetters);
}

export function stopTypingEffects() {
  if (!settings) return;
  settings = undefined;
  document.body.classList.remove('mg-typingCursor');
  document.removeEventListener('beforeinput', handleBeforeInput, true);
  document.removeEventListener('input', handleInput, true);
  document.removeEventListener('focusin', handleFocus, true);
  document.removeEventListener('focusout', hideCursor, true);
  document.removeEventListener('selectionchange', moveCursor);
  window.visualViewport?.removeEventListener('resize', landLetters);
  inputObserver?.disconnect();
  landLetters();
  hideCursor();
  CSS.highlights?.delete(HIGHLIGHT_NAME);
  layer?.remove();
  layer = undefined;
  canvas = undefined;
  cursor = undefined;
  particles = [];
}

function getInput(target: EventTarget | null) {
  const input = target instanceof HTMLElement ? target.closest<HTMLElement>(`#${EDITABLE_INPUT_ID}`) : undefined;
  return input || undefined;
}

// The keyboard of the iPhone shifts the whole page, fixed layers included, so places on the screen are counted from
// the layer itself
function toLayer(rect: DOMRect) {
  const { left, top } = getLayer().getBoundingClientRect();
  return new DOMRect(rect.left - left, rect.top - top, rect.width, rect.height);
}

function landLetters() {
  flyingLetters.forEach(({ finish }) => finish());
}

// The text around has moved, been erased or sent
function landMovedLetters() {
  flyingLetters.forEach(({ range, left, top, finish }) => {
    const rect = range.collapsed ? undefined : range.getBoundingClientRect();
    if (!rect || Math.abs(rect.left - left) > MOVE_THRESHOLD || Math.abs(rect.top - top) > MOVE_THRESHOLD) finish();
  });
}

function getLayer() {
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'mg-typing-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
  }
  return layer;
}

function handleFocus(e: FocusEvent) {
  const input = getInput(e.target);
  if (!input) return;
  previousText = input.textContent || '';
  inputObserver?.disconnect();
  // The app changes the text on its own as well, for example when a message is sent
  inputObserver = new MutationObserver(() => {
    landMovedLetters();
    moveCursor();
  });
  inputObserver.observe(input, { childList: true, characterData: true, subtree: true });
  requestAnimationFrame(moveCursor);
}

function handleBeforeInput(e: InputEvent) {
  deletedLetters = [];
  const input = getInput(e.target);
  if (!input || !settings) return;
  previousText = input.textContent || '';
  if (!settings.deleteParticles || !e.inputType.startsWith('delete')) return;

  const range = getDeletedRange(input);
  const text = range?.toString();
  if (!range || !text?.trim() || text.length > settings.massDeleteThreshold) return;
  const { color } = getComputedStyle(input);
  deletedLetters = Array.from(range.getClientRects()).map((rect) => ({ rect: toLayer(rect), color }));
}

function getDeletedRange(input: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return undefined;
  const range = selection.getRangeAt(0).cloneRange();
  if (!range.collapsed) return range;
  const end = getTextOffset(input, range);
  // A letter outside the basic plane takes two units
  const text = input.textContent || '';
  const length = /[\uDC00-\uDFFF]/.test(text.charAt(end - 1)) ? 2 : 1;
  return end >= length ? buildRange(input, end - length, end) : undefined;
}

function getTextOffset(input: HTMLElement, range: Range) {
  const before = document.createRange();
  before.selectNodeContents(input);
  before.setEnd(range.endContainer, range.endOffset);
  return before.toString().length;
}

function buildRange(input: HTMLElement, start: number, end: number) {
  const walker = document.createTreeWalker(input, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let offset = 0;
  let hasStart = false;
  let node = walker.nextNode();
  while (node) {
    const length = node.textContent!.length;
    if (!hasStart && start < offset + length) {
      range.setStart(node, start - offset);
      hasStart = true;
    }
    if (hasStart && end <= offset + length) {
      range.setEnd(node, end - offset);
      return range;
    }
    offset += length;
    node = walker.nextNode();
  }
  return undefined;
}

function handleInput(e: Event) {
  const input = getInput(e.target);
  if (!input || !settings) return;

  const text = input.textContent || '';
  const before = previousText;
  previousText = text;
  deletedLetters.forEach(({ rect, color }) => explode(rect, color));
  deletedLetters = [];
  requestAnimationFrame(moveCursor);
  landMovedLetters();

  // Only a letter typed at the cursor flies in: the keyboard also corrects, replaces and dictates
  const { data, inputType, isComposing } = e as InputEvent;
  if (inputType !== 'insertText' || isComposing || !data || data.length > MAX_ANIMATED_LETTERS) return;
  if (settings.shouldSkipSpaces && !data.trim()) return;
  const selection = window.getSelection();
  if (!selection?.rangeCount || !selection.isCollapsed) return;
  const end = getTextOffset(input, selection.getRangeAt(0));
  const start = end - data.length;
  if (start < 0 || text !== before.slice(0, start) + data + before.slice(start)) return;
  const range = buildRange(input, start, end);
  if (range) animateLetters(input, range, data);
}

function animateLetters(input: HTMLElement, range: Range, letters: string) {
  const screenRect = range.getBoundingClientRect();
  if (!settings || !screenRect.width) return;
  const rect = toLayer(screenRect);

  const {
    duration, blurRadius, slideDistance, startScale, startAngle, assembleParticles, spoilerParticles, spoilerDuration,
  } = settings;
  const style = getComputedStyle(input);
  const letter = document.createElement('span');
  letter.className = 'mg-typing-letter';
  letter.textContent = letters;
  letter.style.cssText = `left:${rect.left}px;top:${rect.top}px;height:${rect.height}px;line-height:${rect.height}px;`
    + `font:${style.font};line-height:${rect.height}px;letter-spacing:${style.letterSpacing};color:${style.color}`;
  getLayer().appendChild(letter);

  let highlight: Highlight | undefined;
  if (typeof Highlight !== 'undefined' && CSS.highlights) {
    highlight = CSS.highlights.get(HIGHLIGHT_NAME) || new Highlight();
    CSS.highlights.set(HIGHLIGHT_NAME, highlight);
    highlight.add(range);
  }

  if (assembleParticles) gather(rect, style.color, assembleParticles);
  if (spoilerParticles) coverWithSpoiler(rect, style.color, spoilerParticles, spoilerDuration);

  const blur = blurRadius ? { filter: `blur(${blurRadius}px)` } : undefined;
  const animation = letter.animate([
    {
      opacity: 0,
      transform: `translateY(${slideDistance}px) scale(${startScale}) rotate(${startAngle}deg)`,
      ...blur,
    },
    { opacity: 1, transform: 'none', ...(blur && { filter: 'blur(0)' }) },
  ], {
    duration,
    easing: EASING,
    delay: spoilerParticles ? spoilerDuration / 2 : 0,
    fill: 'backwards',
  });
  const finish = () => {
    flyingLetters = flyingLetters.filter(({ element }) => element !== letter);
    highlight?.delete(range);
    letter.remove();
  };
  flyingLetters.push({
    range, element: letter, left: screenRect.left, top: screenRect.top, finish,
  });
  animation.onfinish = finish;
  animation.oncancel = finish;
}

// Particles

function addParticles(newParticles: Particle[]) {
  particles = [...particles, ...newParticles].slice(-MAX_PARTICLES);
  if (!isDrawing) {
    isDrawing = true;
    requestAnimationFrame(drawParticles);
  }
}

function getParticleCount(density: number) {
  return Math.min(density * 6, 120);
}

function getParticleSize() {
  return 0.8 + (settings?.particleSize || 0) / 50;
}

function pickPoint(rect: DOMRect) {
  return {
    x: rect.left + Math.random() * rect.width,
    // The letter takes the middle of its line
    y: rect.top + rect.height * (0.22 + Math.random() * 0.56),
  };
}

function explode(rect: DOMRect, color: string) {
  if (!settings) return;
  const spread = 12 + settings.particleSpeed * 0.6;
  addParticles(Array.from({ length: getParticleCount(settings.deleteParticles) }, () => {
    const { x, y } = pickPoint(rect);
    return {
      x,
      y,
      targetX: x + Math.random() * spread,
      targetY: y - Math.random() * spread,
      color,
      size: getParticleSize(),
      start: performance.now() + ((x - rect.left) / (rect.width || 1)) * 120,
      duration: PARTICLE_DURATION,
    };
  }));
}

function gather(rect: DOMRect, color: string, density: number) {
  if (!settings) return;
  const spread = 10 + settings.particleSpeed * 0.5;
  const { duration } = settings;
  addParticles(Array.from({ length: getParticleCount(density) }, () => {
    const { x, y } = pickPoint(rect);
    return {
      x: x + (Math.random() - 0.5) * spread * 2,
      y: y + (Math.random() - 0.5) * spread * 2,
      targetX: x,
      targetY: y,
      color,
      size: getParticleSize(),
      start: performance.now(),
      duration,
      isGathering: true,
    };
  }));
}

function coverWithSpoiler(rect: DOMRect, color: string, density: number, duration: number) {
  addParticles(Array.from({ length: getParticleCount(density) }, () => {
    const { x, y } = pickPoint(rect);
    return {
      x,
      y,
      targetX: x + (Math.random() - 0.5) * 8,
      targetY: y + (Math.random() - 0.5) * 8,
      color,
      size: getParticleSize(),
      start: performance.now(),
      duration: duration * (0.6 + Math.random() * 0.4),
      isSpoiler: true,
    };
  }));
}

function drawParticles(now: number) {
  if (!canvas) {
    canvas = document.createElement('canvas');
    getLayer().appendChild(canvas);
  }
  const ratio = Math.min(window.devicePixelRatio, 2);
  const { offsetWidth, offsetHeight } = getLayer();
  if (canvas.width !== offsetWidth * ratio || canvas.height !== offsetHeight * ratio) {
    canvas.width = offsetWidth * ratio;
    canvas.height = offsetHeight * ratio;
  }
  const context = canvas.getContext('2d')!;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, offsetWidth, offsetHeight);

  particles = particles.filter(({ start, duration }) => now < start + duration);
  particles.forEach((particle) => {
    const progress = Math.max(0, (now - particle.start) / particle.duration);
    const eased = 1 - (1 - progress) ** 2;
    context.globalAlpha = getParticleOpacity(particle, progress);
    context.fillStyle = particle.color;
    context.fillRect(
      particle.x + (particle.targetX - particle.x) * eased,
      particle.y + (particle.targetY - particle.y) * eased,
      particle.size,
      particle.size,
    );
  });
  context.globalAlpha = 1;

  isDrawing = Boolean(particles.length);
  if (isDrawing) {
    requestAnimationFrame(drawParticles);
  } else {
    canvas.remove();
    canvas = undefined;
  }
}

function getParticleOpacity({ isGathering, isSpoiler }: Particle, progress: number) {
  if (isSpoiler) return Math.sin(progress * Math.PI) * 0.9;
  return isGathering ? 0.2 + progress * 0.8 : 1 - progress;
}

// Cursor

function hideCursor() {
  window.clearInterval(cursorTimer);
  cursorTimer = undefined;
  cursor?.remove();
  cursor = undefined;
  cursorX = undefined;
  cursorY = undefined;
}

function moveCursor() {
  if (!settings?.withCursor) return;
  const input = getInput(document.activeElement);
  const selection = window.getSelection();
  if (!input || !selection?.rangeCount || !selection.isCollapsed || !input.contains(selection.anchorNode)) {
    hideCursor();
    return;
  }

  const rect = toLayer(getCaretRect(input, selection.getRangeAt(0)));
  const inputRect = toLayer(input.parentElement!.getBoundingClientRect());
  if (rect.top < inputRect.top - rect.height || rect.bottom > inputRect.bottom + rect.height) {
    hideCursor();
    return;
  }

  if (!cursor) {
    cursor = document.createElement('div');
    cursor.className = 'mg-typing-cursor';
    getLayer().appendChild(cursor);
    // The input moves without any event: replies, the keyboard and new lines push it
    cursorTimer = window.setInterval(moveCursor, CURSOR_CHECK_INTERVAL);
  }
  if (rect.left === cursorX && rect.top === cursorY) return;
  const duration = Math.round(300 - Math.min(settings.cursorSpeed, 100) * 2.4);
  // It glides along the line only, and jumps when the line itself moves
  const distance = cursorX === undefined || rect.top !== cursorY ? 0 : Math.abs(rect.left - cursorX);
  cursor.style.width = `${settings.cursorWidth}px`;
  cursor.style.height = `${rect.height}px`;
  cursor.style.transition = distance ? `translate ${duration}ms ${EASING}` : 'none';
  cursor.style.translate = `${rect.left}px ${rect.top}px`;
  if (settings.isCursorLiquid && distance) {
    cursor.animate([
      { scale: '1 1' }, { scale: `${1 + Math.min(distance / 6, 4)} 0.82`, offset: 0.35 }, { scale: '1 1' },
    ], { duration: duration + 80, easing: 'ease-out' });
  }
  // Stays lit while it moves
  cursor.getAnimations().forEach((animation) => {
    if ('animationName' in animation) animation.currentTime = 0;
  });
  cursorX = rect.left;
  cursorY = rect.top;
}

function getCaretRect(input: HTMLElement, range: Range) {
  const rects = range.getClientRects();
  if (rects.length) return rects[rects.length - 1];

  // An empty line has no rectangle of its own
  const rect = input.getBoundingClientRect();
  const { lineHeight, paddingLeft, paddingTop } = getComputedStyle(input);
  return new DOMRect(
    rect.left + parseFloat(paddingLeft), rect.top + parseFloat(paddingTop), 0, parseFloat(lineHeight) || rect.height,
  );
}
