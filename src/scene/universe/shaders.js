import { NOISE } from '../glsl'

// One card per phrase. It lies along its orbit, so a ring reads as a line of handwriting,
// and rolls about that line to face the eye.
export const WORD_VS = /* glsl */ `
uniform float uTime, uClock, uFade, uTap, uHeight, uRows, uPulse;
attribute vec4 aOrbit; // radius, angle, lift above the ring's plane, speed
attribute vec4 aFrom;  // where it flies in from, seed
attribute vec4 aWord;  // row in the atlas, width / height, delay, ring's lean
varying vec2 vUv;
varying float vA, vHeat;
vec3 onRing(float a) {
  vec3 p = vec3(cos(a) * aOrbit.x, aOrbit.z, sin(a) * aOrbit.x);
  float c = cos(aWord.w), s = sin(aWord.w);
  return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z);
}
void main() {
  float seed = aFrom.w;
  float a = aOrbit.y - uTime * aOrbit.w;
  vec3 home = onRing(a);
  vec3 along = normalize(onRing(a - 0.01) - home);
  // the words fly in from far away and settle into their ring
  float k = clamp((uClock - aWord.z) / 2.8, 0.0, 1.0);
  float e = 1.0 - pow(1.0 - k, 3.0);
  // a tap throws them outward for a moment; then they come back to each other
  float t = max(uTap - aOrbit.x * 0.12, 0.0);
  float away = smoothstep(0.0, 0.7, t) * (1.0 - smoothstep(1.3 + seed * 0.5, 3.6 + seed * 0.9, t));
  vec3 p = mix(aFrom.xyz, home, e);
  p += (normalize(home) * (0.7 + seed * 1.5) + vec3(0.0, sin(seed * 40.0) * 1.1, 0.0)) * away;
  vec3 at = (modelMatrix * vec4(p, 1.0)).xyz;
  float unit = length(modelMatrix[0].xyz);
  vec3 right = normalize(mat3(modelMatrix) * along);
  vec3 toEye = normalize(cameraPosition - at);
  // always written left to right as seen from here; it turns over while it is edge-on
  vec3 screen = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  float side = dot(right, screen);
  if (side < 0.0) right = -right;
  // still in flight: it faces the eye like a sprite
  float loose = max(1.0 - e, away);
  right = normalize(mix(right, screen, loose));
  vec3 up = normalize(cross(toEye, right));
  // settled words lean back into the ring's plane, so neighbouring lines never run into each other
  vec3 flat_ = cross(normalize(mat3(modelMatrix) * vec3(-sin(aWord.w), cos(aWord.w), 0.0)), right);
  flat_ *= dot(flat_, up) < 0.0 ? -1.0 : 1.0;
  up = normalize(mix(up, flat_, 0.68 * (1.0 - loose)));
  float h = uHeight * unit;
  at += (right * position.x * aWord.y + up * position.y) * h;
  float edge = abs(dot(right, toEye));
  vA = uFade * smoothstep(0.0, 0.15, k) * mix(1.0 - smoothstep(0.9, 0.995, edge), 1.0, loose);
  vA *= 0.82 + 0.18 * sin(uTime * (0.6 + seed) + seed * 50.0) + uPulse * 0.45 * (1.0 - away);
  vA *= 1.0 - 0.72 * away; // dimmer while scattered: a note is being read over them
  vHeat = exp(-max(length(p) - 0.9, 0.0) * 0.75);
  vUv = vec2((position.x + 0.5) * aWord.y / 8.0, (uRows - aWord.x - 0.5 + position.y) / uRows);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`

export const WORD_FS = /* glsl */ `
uniform sampler2D uWords;
varying vec2 vUv;
varying float vA, vHeat;
void main() {
  float ink = texture2D(uWords, vUv, -0.5).r;
  vec3 col = mix(vec3(1.0, 0.66, 0.82), vec3(1.0, 0.72, 0.4), vHeat);
  gl_FragColor = vec4(col * ink * vA * 1.15, 1.0);
}`

export const SUN_VS = /* glsl */ `
varying vec3 vP, vN, vV;
void main() {
  vP = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`

export const SUN_FS = /* glsl */ `
uniform float uTime, uPulse, uFade;
varying vec3 vP, vN, vV;
${NOISE}
void main() {
  vec3 p = normalize(vP) * 3.2;
  // slow boiling: noise pushed around by more noise
  vec3 q = vec3(fbm3lite(p + uTime * 0.06), fbm3lite(p + vec3(5.2, 1.3, 8.4) - uTime * 0.05), fbm3lite(p + 9.1));
  float n = fbm3(p * 1.5 + q * 2.4 + vec3(0.0, uTime * 0.05, 0.0));
  float grain = vnoise3(p * 9.0 + q * 3.0 + uTime * 0.2);
  float heat = smoothstep(0.25, 0.75, n) + (grain - 0.5) * 0.2;
  vec3 col = mix(vec3(0.7, 0.1, 0.02), vec3(1.0, 0.36, 0.06), smoothstep(0.0, 0.5, heat));
  col = mix(col, vec3(1.0, 0.72, 0.3), smoothstep(0.55, 1.05, heat));
  float mu = max(dot(normalize(vN), normalize(vV)), 0.0);
  col *= 0.5 + 0.75 * pow(mu, 0.5);                       // darker toward the limb
  col += vec3(1.0, 0.4, 0.14) * pow(1.0 - mu, 3.0) * 0.9; // and a thin burning rim
  gl_FragColor = vec4(col * (1.0 + uPulse * 0.5) * uFade, 1.0);
}`

export const CORONA_FS = /* glsl */ `
uniform float uTime, uPulse, uFade;
varying vec2 vUv;
${NOISE}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  vec2 d = p / max(r, 1e-4);
  // noise on a circle, so the rays have no seam
  float rays = vnoise3(vec3(d * 3.0, r * 2.0 - uTime * 0.12)) * 0.6 + vnoise3(vec3(d * 8.0, r * 3.0 - uTime * 0.2)) * 0.4;
  float glow = exp(-r * 5.2) * 1.5 + exp(-r * r * 9.0) * 0.18;
  float v = glow * (0.55 + 0.9 * rays) * smoothstep(1.0, 0.6, r) * (1.0 + uPulse) * uFade;
  gl_FragColor = vec4(mix(vec3(1.0, 0.3, 0.16), vec3(1.0, 0.68, 0.34), exp(-r * 4.0)) * v, 1.0);
}`

export const DUST_VS = /* glsl */ `
uniform float uTime, uClock, uFade, uTap, uPx;
attribute vec4 aOrbit; // radius, angle, height, speed
attribute vec2 aS;     // seed, ring's lean
varying float vA;
void main() {
  float a = aOrbit.y - uTime * aOrbit.w;
  float open = smoothstep(0.0, 1.0, (uClock - 0.8 - aS.x) / 3.0);
  float t = max(uTap - aOrbit.x * 0.12, 0.0);
  float r = aOrbit.x * (0.3 + 0.7 * open) + smoothstep(0.0, 0.7, t) * (1.0 - smoothstep(1.3, 3.8, t)) * (0.3 + aS.x);
  vec3 p = vec3(cos(a) * r, aOrbit.z, sin(a) * r);
  float c = cos(aS.y), s = sin(aS.y);
  p = vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vA = open * uFade * (0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (0.7 + aS.x * 2.0) + aS.x * 90.0), 3.0));
  gl_PointSize = min((0.9 + fract(aS.x * 17.0) * 1.5) * uPx * 9.0 / -mv.z, 8.0 * uPx);
  gl_Position = projectionMatrix * mv;
}`

export const DUST_FS = /* glsl */ `
varying float vA;
void main() {
  float core = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
  gl_FragColor = vec4(vec3(1.0, 0.76, 0.62) * core * core * vA * 1.1, 1.0);
}`
