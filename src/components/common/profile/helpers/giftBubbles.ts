import { buildColor } from '../../../../lib/color';
import {
  GLASS_SHADER, QUAD_REACH, SPRITE_SHADER, VERTEX_SHADER,
} from './giftBubbleShaders';

// Pinned gifts fly around the avatar in glass bubbles, in front of it below and behind it above. All sizes are in CSS
// pixels, and all of the drawing is done by the graphics chip.

export type BubbleGift = {
  picture: HTMLImageElement;
  pattern?: HTMLImageElement;
  centerColor: string;
  edgeColor: string;
};

export type BubbleStage = {
  width: number;
  height: number;
  avatar: { x: number; y: number; radius: number };
  /** What the glass bends: the avatar and the name */
  scene?: { picture: HTMLCanvasElement; x: number; y: number; width: number; height: number };
};

type Vector = [number, number, number];
type Symbol = { direction: Vector; size: number; angle: number; phase: number };
type Bubble = {
  phase: number;
  reach: number;
  lift: number;
  tilt: number;
  spin: number;
  seed: [number, number];
  waves: Vector;
  phases: Vector;
  symbols: Symbol[];
  light: Vector;
  deep: Vector;
  bornAt: number;
  touchedAt: number;
  picture: WebGLTexture;
  pattern?: WebGLTexture;
};
type Place = { x: number; y: number; radius: number; depth: number };
type Program = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> };

export type GiftBubbles = ReturnType<typeof createGiftBubbles>;

const TURN = Math.PI * 2;
const ORBIT_TIME = 16;
// Relative to the radius of the avatar
const BUBBLE_RADIUS = 0.63;
const REACHES = [2.62, 1.98, 2.36];
const LIFT = 1.3;
const EDGE_MARGIN = 4;
const CROWD_SCALE = [1, 1, 0.94, 0.86, 0.78, 0.72, 0.66];
const PICTURE_PART = 0.54;
const PICTURE_PIXELS = 160;
const PATTERN_PIXELS = 40;
const SYMBOLS_COUNT = 16;
const SYMBOL_DISTANCE = 0.8;
const APPEAR_TIME = 0.8;
const APPEAR_STEP = 0.14;
const RIPPLE_TIME = 1.1;
const RIPPLE = 0.05;
const TOUCH_MARGIN = 6;

const random = (min: number, max: number) => min + Math.random() * (max - min);

export function createGiftBubbles(canvas: HTMLCanvasElement, gifts: BubbleGift[]) {
  const context = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false, depth: false });
  const glass = context && buildProgram(context, GLASS_SHADER);
  const sprite = context && buildProgram(context, SPRITE_SHADER);
  if (!context || !glass || !sprite) return undefined;
  const gl = context;

  const start = random(0, TURN);
  const shift = Math.floor(random(0, 2));
  const scale = CROWD_SCALE[Math.min(gifts.length, CROWD_SCALE.length - 1)];
  const bubbles = gifts.map((gift, index): Bubble => {
    const reach = REACHES[(index + shift) % REACHES.length];
    return {
      ...buildBubble(gift, start + index / gifts.length * TURN, reach),
      bornAt: index * APPEAR_STEP,
      picture: buildTexture(gl, shrink(gift.picture, PICTURE_PIXELS)),
      pattern: gift.pattern && buildTexture(gl, shrink(gift.pattern, PATTERN_PIXELS)),
    };
  });

  let stage: BubbleStage | undefined;
  let sceneTexture = buildTexture(gl, buildCanvas(1));
  let pixelRatio = 1;
  let time = 0;
  let places: Place[] = [];

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function setStage(newStage: BubbleStage, newPixelRatio: number) {
    const hasNewScene = newStage.scene?.picture !== stage?.scene?.picture;
    stage = newStage;
    pixelRatio = newPixelRatio;
    const width = Math.round(stage.width * pixelRatio);
    const height = Math.round(stage.height * pixelRatio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    if (hasNewScene) {
      gl.deleteTexture(sceneTexture);
      sceneTexture = buildTexture(gl, stage.scene?.picture || buildCanvas(1));
    }
  }

  function getPlace(bubble: Bubble): Place {
    const { width, avatar } = stage!;
    const angle = bubble.phase + time / ORBIT_TIME * TURN;
    const depth = Math.sin(angle);
    const birth = getSpring((time - bubble.bornAt) / APPEAR_TIME);
    const size = avatar.radius * BUBBLE_RADIUS * scale;
    const radius = size * (1 + depth * (depth > 0 ? 0.15 : 0.34)) * birth;
    const room = Math.min(avatar.x, width - avatar.x) - size - EDGE_MARGIN;
    const x = Math.cos(angle) * Math.max(Math.min(avatar.radius * bubble.reach, room), avatar.radius + size);
    const y = depth * avatar.radius * bubble.lift;
    const cos = Math.cos(bubble.tilt);
    const sin = Math.sin(bubble.tilt);
    const spread = 0.35 + 0.65 * birth;
    return {
      x: avatar.x + (x * cos - y * sin) * spread,
      y: avatar.y + (x * sin + y * cos + Math.sin(time * 0.9 + bubble.phase * 3) * 2) * spread,
      radius,
      depth,
    };
  }

  function useProgram({ program, uniforms }: Program, isBehind: boolean) {
    const { width, height, avatar } = stage!;
    gl.useProgram(program);
    gl.uniform2f(uniforms.u_view, width, height);
    gl.uniform3f(uniforms.u_avatar, avatar.x, avatar.y, avatar.radius);
    gl.uniform1f(uniforms.u_pixel, 1 / pixelRatio);
    gl.uniform1f(uniforms.u_isBehind, isBehind ? 1 : 0);
  }

  function drawGlass(bubble: Bubble, { x, y, radius, depth }: Place) {
    const { uniforms } = glass!;
    const box = stage!.scene;
    const ripple = Math.max(0, 1 - (time - bubble.touchedAt) / RIPPLE_TIME);
    useProgram(glass!, depth < 0);
    gl.uniform2f(uniforms.u_center, x, y);
    gl.uniform2f(uniforms.u_origin, x, y);
    gl.uniform2f(uniforms.u_half, radius * QUAD_REACH, radius * QUAD_REACH);
    gl.uniform1f(uniforms.u_angle, 0);
    gl.uniform1f(uniforms.u_radius, radius);
    gl.uniform1f(uniforms.u_time, time);
    gl.uniform1f(uniforms.u_alpha, Math.min(1, Math.max(0, (time - bubble.bornAt) / APPEAR_TIME * 2)));
    gl.uniform2f(uniforms.u_seed, ...bubble.seed);
    gl.uniform4f(uniforms.u_waves, ...bubble.waves, RIPPLE * ripple * ripple);
    gl.uniform4f(uniforms.u_phases, ...bubble.phases, 0);
    gl.uniform3f(uniforms.u_light, ...bubble.light);
    gl.uniform3f(uniforms.u_deep, ...bubble.deep);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
    gl.uniform1i(uniforms.u_scene, 0);
    gl.uniform4f(uniforms.u_sceneBox, box?.x || 0, box?.y || 0, box?.width || 1, box?.height || 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function drawSprite(
    texture: WebGLTexture, x: number, y: number, size: number, angle: number, alpha: number, color?: Vector,
  ) {
    const { uniforms } = sprite!;
    gl.uniform2f(uniforms.u_center, x, y);
    gl.uniform2f(uniforms.u_half, size, size);
    gl.uniform1f(uniforms.u_angle, angle);
    gl.uniform4f(uniforms.u_color, ...(color || [1, 1, 1] as Vector), alpha);
    gl.uniform1f(uniforms.u_isMask, color ? 1 : 0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function drawSymbols(bubble: Bubble, place: Place, isFront: boolean) {
    if (!bubble.pattern) return;
    const turn = time * bubble.spin;
    bubble.symbols.forEach(({
      direction: [x, y, z], size, angle, phase,
    }) => {
      const turnedX = x * Math.cos(turn) + z * Math.sin(turn);
      const turnedZ = z * Math.cos(turn) - x * Math.sin(turn);
      if ((turnedZ > 0) !== isFront) return;
      const twinkle = 0.72 + 0.28 * Math.sin(time * 1.7 + phase);
      drawSprite(
        bubble.pattern!,
        place.x + turnedX * SYMBOL_DISTANCE * place.radius,
        place.y + y * SYMBOL_DISTANCE * place.radius,
        place.radius * size * (1 + turnedZ * 0.3),
        angle + Math.sin(time * 0.6 + phase) * 0.3,
        (0.56 + turnedZ * 0.34) * twinkle,
        [1, 1, 1],
      );
    });
  }

  function draw() {
    if (!stage || gl.isContextLost()) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    places = bubbles.map(getPlace);
    const order = bubbles.map((_, index) => index).sort((a, b) => places[a].depth - places[b].depth);
    order.forEach((index) => {
      const bubble = bubbles[index];
      const place = places[index];
      if (place.radius < 1) return;
      drawGlass(bubble, place);
      useProgram(sprite!, place.depth < 0);
      gl.uniform1i(sprite!.uniforms.u_image, 0);
      drawSymbols(bubble, place, false);
      drawSprite(
        bubble.picture,
        place.x,
        place.y + Math.sin(time * 1.1 + bubble.phase) * place.radius * 0.03,
        place.radius * PICTURE_PART,
        Math.sin(time * 0.8 + bubble.phase * 2) * 0.12,
        1,
      );
      drawSymbols(bubble, place, true);
    });
  }

  return {
    setStage,

    /** Seconds since the last frame */
    advance(seconds: number) {
      time += seconds;
      draw();
    },

    /** A picture without motion: the bubbles stand beside the avatar and leave the name alone */
    settle() {
      const count = bubbles.length;
      bubbles.forEach((bubble, index) => {
        bubble.phase = count === 1 ? -0.35 : Math.PI + (index + 0.5) / count * Math.PI
          + (index < count / 2 ? -1 : 1) * 0.2 / count;
        bubble.bornAt = -APPEAR_TIME * 2;
        bubble.tilt = 0;
      });
      time = 0;
      draw();
    },

    getBubbleAt(x: number, y: number) {
      const { avatar } = stage || {};
      const isOnAvatar = avatar && Math.hypot(x - avatar.x, y - avatar.y) < avatar.radius;
      let found: number | undefined;
      places.forEach((place, index) => {
        if (Math.hypot(x - place.x, y - place.y) > place.radius + TOUCH_MARGIN) return;
        if (isOnAvatar && place.depth < 0) return;
        if (found === undefined || place.depth > places[found].depth) found = index;
      });
      return found;
    },

    ripple(index: number) {
      bubbles[index].touchedAt = time;
    },

    destroy() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

function buildBubble(gift: BubbleGift, phase: number, reach: number) {
  return {
    phase,
    reach: reach * random(0.97, 1.03),
    lift: LIFT * random(0.94, 1.06),
    tilt: random(-0.13, 0.13),
    spin: random(0.2, 0.3) * (Math.random() < 0.5 ? -1 : 1),
    seed: [random(0, 40), random(0, 40)] as [number, number],
    waves: [random(0.05, 0.1), random(0.025, 0.055), random(0.008, 0.02)] as Vector,
    phases: [random(0, TURN), random(0, TURN), random(0, TURN)] as Vector,
    symbols: buildSymbols(),
    light: readColor(gift.centerColor),
    deep: readColor(gift.edgeColor),
    touchedAt: -RIPPLE_TIME,
  };
}

// Even over the ball, but not in rows
function buildSymbols() {
  return Array.from({ length: SYMBOLS_COUNT }, (_, index): Symbol => {
    const y = 1 - (index + random(0.2, 0.8)) / SYMBOLS_COUNT * 2;
    const ring = Math.sqrt(1 - y * y);
    const turn = index * 2.4 + random(-0.4, 0.4);
    return {
      direction: [Math.cos(turn) * ring, y, Math.sin(turn) * ring],
      size: random(0.065, 0.12),
      angle: random(-0.5, 0.5),
      phase: random(0, TURN),
    };
  });
}

function getSpring(progress: number) {
  if (progress <= 0) return 0;
  return 1 - Math.exp(-5.5 * progress) * Math.cos(6.5 * progress);
}

function readColor(color: string) {
  return buildColor(color).coords.map((channel) => channel || 0) as Vector;
}

function shrink(image: HTMLImageElement, size: number) {
  const canvas = buildCanvas(size);
  const context = canvas.getContext('2d')!;
  const scale = size / Math.max(image.naturalWidth || size, image.naturalHeight || size);
  const width = (image.naturalWidth || size) * scale;
  const height = (image.naturalHeight || size) * scale;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
  return canvas;
}

function buildCanvas(size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function buildTexture(gl: WebGLRenderingContext, picture: HTMLCanvasElement) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return texture;
}

function buildProgram(gl: WebGLRenderingContext, fragmentSource: string): Program | undefined {
  const program = gl.createProgram();
  if (!program) return undefined;
  ([[gl.VERTEX_SHADER, VERTEX_SHADER], [gl.FRAGMENT_SHADER, fragmentSource]] as const).forEach(([type, source]) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  });
  gl.bindAttribLocation(program, 0, 'a_corner');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.getAttachedShaders(program)?.forEach((shader) => {
      // eslint-disable-next-line no-console
      console.error('[GiftBubbles]', gl.getShaderInfoLog(shader));
    });
    return undefined;
  }

  const uniforms: Program['uniforms'] = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < count; i++) {
    const { name } = gl.getActiveUniform(program, i)!;
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}
