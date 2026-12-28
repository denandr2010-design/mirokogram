import type { CoverPalette } from './coverColor';

// The backdrop of the wave: swells of light in the colors of the cover. It is drawn small and stretched, and stands
// still while nothing plays, so it costs next to nothing.

type Color = [red: number, green: number, blue: number];

const SCALE = 0.4;
const FRAME_DURATION = 1000 / 30;
const COLOR_DURATION = 1200;
const REST_ENERGY = 0.35;
const ENERGY_DURATION = 900;
const MAX_FRAME_DELTA = 100;

const VERTEX_SHADER = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }';
const FRAGMENT_SHADER = `
precision highp float;
uniform vec2 size;
uniform float time;
uniform float energy;
uniform vec3 main1;
uniform vec3 main2;

float swell(float x, float seed) {
  return sin(x * (2.1 + seed * 0.55) + time * (0.34 - seed * 0.045) + seed * 2.4) * 0.6
    + sin(x * (4.3 - seed * 0.4) - time * (0.23 + seed * 0.05) + seed * 4.1) * 0.28
    + sin(x * (7.9 + seed) + time * 0.61 + seed) * 0.12;
}

void main() {
  vec2 p = gl_FragCoord.xy / size;
  float x = (p.x - 0.5) * size.x / size.y * 2.4;
  vec3 color = main1 * (0.10 + 0.34 * smoothstep(0.35, 1.0, p.y));

  for (float i = 0.0; i < 5.0; i++) {
    float share = i / 4.0;
    float crest = 0.93 - share * 0.52 + swell(x, i) * (0.05 + 0.055 * energy);
    float depth = crest - p.y;
    float body = smoothstep(-0.012, 0.03, depth) * exp(-max(depth, 0.0) * (4.6 + share * 3.0));
    float rim = exp(-abs(depth - 0.01) * (48.0 + 30.0 * share));
    float shine = 0.55 + 0.45 * sin(x * 1.7 + time * 0.5 + i * 1.9);
    vec3 tint = mix(main1, main2, fract(share * 1.5 + 0.1 * sin(time * 0.13 + i)));
    color += tint * body * (0.34 + 0.16 * energy) + (tint + 0.22) * rim * shine * (0.16 + 0.26 * energy);
  }

  color *= smoothstep(0.08, 0.52, p.y);
  color = color / (1.0 + max(max(color.r, color.g), color.b) * 0.22);
  float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(color + (noise - 0.5) / 128.0, 1.0);
}`;

export type WaveBackdrop = ReturnType<typeof createWaveBackdrop>;

export function createWaveBackdrop(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', {
    antialias: false, depth: false, powerPreference: 'low-power',
  });
  let program = gl ? buildProgram(gl) : undefined;
  let colors: [Color, Color] | undefined;
  let fromColors: [Color, Color] | undefined;
  let changedAt = 0;
  let energy = REST_ENERGY;
  let isMoving = false;
  let time = Math.random() * 100;
  let lastFrameAt = 0;
  let frame: number | undefined;

  // Phones take the picture away from pages in the background
  function handleLost(e: Event) {
    e.preventDefault();
    program = undefined;
  }

  function handleRestored() {
    program = buildProgram(gl!);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    draw(performance.now());
  }

  function handleVisibility() {
    if (!document.hidden) draw(performance.now());
  }

  canvas.addEventListener('webglcontextlost', handleLost);
  canvas.addEventListener('webglcontextrestored', handleRestored);
  document.addEventListener('visibilitychange', handleVisibility);

  function getColors(now: number): [Color, Color] {
    const share = Math.min(1, (now - changedAt) / COLOR_DURATION);
    if (!fromColors || share === 1) return colors!;
    return [mix(fromColors[0], colors![0], share), mix(fromColors[1], colors![1], share)];
  }

  function draw(now: number) {
    if (!gl || !program || !colors) return;
    const [first, second] = getColors(now);
    gl.uniform2f(program.size, canvas.width, canvas.height);
    gl.uniform1f(program.time, time);
    gl.uniform1f(program.energy, energy);
    gl.uniform3f(program.main1, ...first);
    gl.uniform3f(program.main2, ...second);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function run(now: number) {
    frame = undefined;
    const delta = Math.min(MAX_FRAME_DELTA, now - lastFrameAt);
    if (delta < FRAME_DURATION - 4) {
      frame = requestAnimationFrame(run);
      return;
    }
    lastFrameAt = now;
    const target = isMoving ? 1 : 0;
    const change = delta / ENERGY_DURATION;
    energy = target > energy ? Math.min(target, energy + change) : Math.max(target, energy - change);
    time += delta / 1000 * Math.max(energy, isMoving ? 0.3 : 0);
    draw(now);
    if (isMoving || energy > 0 || now - changedAt < COLOR_DURATION) frame = requestAnimationFrame(run);
  }

  function wake() {
    if (frame !== undefined || !colors) return;
    lastFrameAt = performance.now();
    frame = requestAnimationFrame(run);
  }

  return {
    resize(width: number, height: number) {
      if (!gl || !width || !height) return;
      canvas.width = Math.round(width * SCALE);
      canvas.height = Math.round(height * SCALE);
      gl.viewport(0, 0, canvas.width, canvas.height);
      draw(performance.now());
    },
    setPalette({ hue, saturation, secondHue }: CoverPalette) {
      const now = performance.now();
      const next: [Color, Color] = [toColor(hue, saturation), toColor(secondHue, saturation)];
      if (colors && String(next) === String(colors)) return;
      fromColors = colors && getColors(now);
      colors = next;
      changedAt = now;
      wake();
    },
    setIsMoving(value: boolean) {
      isMoving = value;
      wake();
    },
    destroy() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      colors = undefined;
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      document.removeEventListener('visibilitychange', handleVisibility);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

function buildProgram(gl: WebGLRenderingContext) {
  const program = gl.createProgram();
  [[gl.VERTEX_SHADER, VERTEX_SHADER], [gl.FRAGMENT_SHADER, FRAGMENT_SHADER]].forEach(([type, source]) => {
    const shader = gl.createShader(type as number);
    if (!shader) return;
    gl.shaderSource(shader, source as string);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  });
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return undefined;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  // One triangle that covers the whole canvas
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, 'a');
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const find = (name: string) => gl.getUniformLocation(program, name);
  return {
    size: find('size'), time: find('time'), energy: find('energy'), main1: find('main1'), main2: find('main2'),
  };
}

// White letters lie over the colors, so the ones that look light by nature are taken darker
function toColor(hue: number, saturation: number): Color {
  const isLight = hue > 40 && hue < 195;
  const lightness = isLight ? 0.36 : 0.52;
  // A black and white cover stays calm
  const strength = saturation < 0.12 ? saturation : Math.min(0.92, 0.45 + saturation * 0.7);
  const amplitude = strength * Math.min(lightness, 1 - lightness);
  const channel = (shift: number) => {
    const k = (shift + hue / 30) % 12;
    return lightness - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

function mix(from: Color, to: Color, share: number) {
  return from.map((value, index) => value + (to[index] - value) * share) as Color;
}
