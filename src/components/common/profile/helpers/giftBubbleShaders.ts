// A quad larger than the bubble, so that its glow and the gleam on the avatar have a place
export const QUAD_REACH = 1.9;

export const VERTEX_SHADER = `
attribute vec2 a_corner;

uniform vec2 u_view;
uniform vec2 u_center;
uniform vec2 u_half;
uniform float u_angle;

varying vec2 v_corner;
varying vec2 v_point;

void main() {
  vec2 corner = a_corner * u_half;
  float s = sin(u_angle);
  float c = cos(u_angle);
  v_corner = a_corner;
  v_point = u_center + vec2(corner.x * c - corner.y * s, corner.x * s + corner.y * c);
  gl_Position = vec4(v_point.x / u_view.x * 2.0 - 1.0, 1.0 - v_point.y / u_view.y * 2.0, 0.0, 1.0);
}`;

const SHARED = `
precision highp float;

uniform vec3 u_avatar;
uniform float u_pixel;
uniform float u_isBehind;

varying vec2 v_corner;
varying vec2 v_point;

float getAvatarDistance() {
  return length(v_point - u_avatar.xy) - u_avatar.z;
}

// What flies behind the avatar isn't seen through it
float getVisibility() {
  return mix(1.0, smoothstep(-0.5, 0.5, getAvatarDistance() / u_pixel), u_isBehind);
}
`;

export const GLASS_SHADER = `${SHARED}
uniform vec2 u_origin;
uniform float u_radius;
uniform float u_time;
uniform float u_alpha;
uniform vec2 u_seed;
uniform vec4 u_waves;
uniform vec4 u_phases;
uniform vec3 u_light;
uniform vec3 u_deep;
uniform vec4 u_sceneBox;
uniform sampler2D u_scene;

const float REACH = ${QUAD_REACH.toFixed(1)};

float hash(vec2 p) {
  p = fract(p * vec2(127.34, 311.71));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 part = fract(p);
  part = part * part * (3.0 - 2.0 * part);
  return mix(
    mix(hash(cell), hash(cell + vec2(1.0, 0.0)), part.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), part.x),
    part.y
  );
}

float getClouds(vec2 p) {
  return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 3.1) * 0.15;
}

// Slow waves run around the outline, so that each bubble has a form of its own
float getOutline(float angle) {
  return 1.0
    + u_waves.x * sin(angle * 2.0 + u_phases.x + u_time * 0.55)
    + u_waves.y * sin(angle * 3.0 + u_phases.y - u_time * 0.7)
    + u_waves.z * sin(angle * 4.0 + u_phases.z + u_time * 0.95)
    + u_waves.w * sin(angle * 5.0 + u_phases.w - u_time * 4.0);
}

vec4 cover(vec4 top, vec4 bottom) {
  return top + bottom * (1.0 - top.a);
}

void main() {
  vec2 local = v_corner * REACH;
  float len = length(local);
  float outline = getOutline(atan(local.y, local.x));
  float depth = len / outline;
  float gap = (len - outline) * u_radius;
  float inside = smoothstep(0.75, -0.75, gap / u_pixel);

  float turn = u_time * 0.13;
  vec2 flow = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * local * 1.5 + u_seed;
  float clouds = getClouds(flow + 0.5 * getClouds(flow * 0.8 - u_time * 0.07));

  // The wall of a bubble is seen the thicker the closer it is to the edge
  float wall = smoothstep(0.46, 1.04, depth + (clouds - 0.46) * 0.95);
  vec3 tint = mix(u_deep, u_light, 0.45 + clouds * 0.75);
  float thickness = wall * (0.6 + 0.24 * depth) + 0.05;

  // The edge bends what lies behind and turns it over, as a drop does
  vec2 bent = local * (1.0 - 0.94 * pow(min(depth, 1.0), 4.0));
  vec2 scenePoint = (u_origin + bent * u_radius - u_sceneBox.xy) / u_sceneBox.zw;
  vec4 scene = vec4(0.0);
  if (scenePoint.x > 0.0 && scenePoint.x < 1.0 && scenePoint.y > 0.0 && scenePoint.y < 1.0) {
    scene = texture2D(u_scene, scenePoint) * smoothstep(0.42, 0.8, depth) * (1.0 - u_isBehind);
  }

  vec2 direction = local / max(len, 0.001);
  float light = 0.5 + 0.5 * dot(direction, vec2(-0.5, -0.866));
  float backLight = 0.5 - 0.5 * dot(direction, vec2(-0.3, -0.954));

  vec4 color = cover(vec4(tint * thickness, thickness) * (1.0 - 0.42 * scene.a), scene * 0.92);

  // A thin bright film on the very edge
  float film = exp(-pow((gap + 1.0) / 0.85, 2.0)) * (0.2 + 0.42 * light * light + 0.2 * backLight * backLight);
  vec3 filmColor = mix(u_light, vec3(1.0), 0.5);
  color = cover(vec4(filmColor * film, film), color);

  // A soft reflection of the sky
  vec2 sheenPoint = (local - vec2(-0.4, -0.56)) * vec2(1.35, 2.1);
  float sheen = exp(-dot(sheenPoint, sheenPoint) * 4.5) * (0.12 + 0.3 * clouds);
  color = cover(vec4(vec3(sheen), sheen), color) * inside;

  float fade = smoothstep(REACH, REACH * 0.72, len);
  float glow = exp(-max(gap, 0.0) / (u_radius * 0.16)) * 0.2 * (1.0 - inside) * fade;
  color += vec4(u_light * glow, glow * 0.75);
  color *= getVisibility();

  // The bubble throws light on the edge of the avatar next to it
  float gleam = exp(-pow((getAvatarDistance() + 0.9) / 1.25, 2.0))
    * exp(-max(gap, 0.0) / (u_radius * 0.42)) * fade * (1.0 - inside * (1.0 - u_isBehind));
  color = cover(vec4(mix(u_light, vec3(1.0), 0.6) * gleam * 0.85, gleam * 0.85), color);

  gl_FragColor = color * u_alpha;
}`;

export const SPRITE_SHADER = `${SHARED}
uniform sampler2D u_image;
uniform vec4 u_color;
uniform float u_isMask;

void main() {
  vec4 image = texture2D(u_image, v_corner * 0.5 + 0.5);
  gl_FragColor = mix(image, vec4(u_color.rgb * image.a, image.a), u_isMask) * u_color.a * getVisibility();
}`;
