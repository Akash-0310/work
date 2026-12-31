// The garden's shaders, after Her Garden by Arpita Tech AI (see public/garden/CREDIT.txt):
// its wind, its flowers that turn into glowing night twins, its grass and its fireflies,
// reworked to stand on an island that can be turned and tilted.

const WIND = /* glsl */ `
uniform float uTime;
float gustAt(vec2 p, float t) {
  return 0.6 + 0.4 * sin(t * 0.21 + p.x * 0.013) + 0.55 * pow(max(0.5 + 0.5 * sin(t * 0.37 - p.x * 0.5 - p.y * 0.35), 0.0), 6.0);
}
vec2 windAt(vec2 p, float k, float flex, float t) {
  float w = sin(t * 1.3 + p.x * 0.7 + p.y * 0.42) * 0.6 + sin(t * 2.3 + p.x * 1.8 - p.y * 1.2) * 0.25 + sin(t * 0.7 - p.y * 0.24) * 0.5;
  vec2 d = vec2(0.85, 0.35) * (w * 0.55 + 0.45) * gustAt(p, t) + vec2(-0.3, 0.8) * sin(t * 1.9 + p.x * 3.4) * 0.18;
  return d * flex * k * k;
}`

// "day for night", as in the original: cool moonlight, while anything brighter than 1 keeps glowing
const MOONLIGHT = /* glsl */ `
vec3 moonlit(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(c, vec3(l), 0.45) * vec3(0.16, 0.2, 0.32) + max(c - 1.0, 0.0) * 0.55;
}`

export const FLOWER_VS = /* glsl */ `
${WIND}
uniform highp sampler2D uFacts;
uniform float uRows, uGrow, uRipple, uFade;
attribute float aId;
varying vec2 vA, vB;
varying float vT, vGlow, vFile, vWave, vLow;
vec4 fact(int row, int i) { return texelFetch(uFacts, ivec2(i % ${256}, i / ${256} + row * int(uRows)), 0); }
void main() {
  int i = int(aId + 0.5);
  vec4 root = fact(0, i), a = fact(1, i), b = fact(2, i), k = fact(3, i), m = fact(4, i);
  float r = length(root.xz), seed = k.z;
  // it grows from the middle of the garden outward, and later lights up at its own moment
  float g = clamp((uGrow - 0.7 - r * 0.9 - seed * 1.3) / 1.5, 0.0, 1.0);
  g = 1.0 + 2.2 * pow(g - 1.0, 3.0) + 1.2 * pow(g - 1.0, 2.0);
  vT = smoothstep(0.0, 1.0, (uGrow - 5.2 - r * 0.5 - seed * 2.6) / 1.4);
  // a tap sends a ring of light across the flowers
  float front = r - uRipple * 1.9 + 0.2;
  vWave = exp(-front * front * 7.0) * smoothstep(2.6, 1.2, uRipple);
  float s = root.w * g * uFade * (1.0 + 0.1 * vWave) * mix(1.0, m.z > 0.5 ? 1.0 : 1.04, vT);
  if (s < 0.002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 at = (modelMatrix * vec4(root.xyz, 1.0)).xyz;
  float unit = length(modelMatrix[1].xyz);
  vec3 lean = normalize(mat3(modelMatrix) * vec3(m.x, 1.0, m.y));
  // a standing card: turns to face the eye about its own stem, and leans back a little to meet it
  vec3 toEye = normalize(cameraPosition - at);
  vec3 right = normalize(cross(lean, toEye));
  vec3 up = normalize(lean + normalize(cross(toEye, right)) * 0.45);
  float x = position.x * m.w;
  vec2 sway = windAt(root.xz, position.y, 0.13 * s, uTime);
  vec3 p = at + (right * x * mix(k.x, k.y, vT) + up * position.y) * s * unit;
  p += mat3(modelMatrix) * vec3(sway.x, 0.0, sway.y);
  vec2 q = vec2(position.x + 0.5, position.y);
  vA = a.xy + q * a.zw;
  vB = b.xy + q * b.zw;
  vGlow = k.w;
  vFile = m.z;
  vLow = position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

export const FLOWER_FS = /* glsl */ `
uniform sampler2D uDay, uDark;
uniform float uPulse;
varying vec2 vA, vB;
varying float vT, vGlow, vFile, vWave, vLow;
${MOONLIGHT}
void main() {
  vec2 ax = dFdx(vA), ay = dFdy(vA), bx = dFdx(vB), by = dFdy(vB);
  vec4 d = vec4(0.0), n = vec4(0.0);
  if (vFile > 0.5) {
    if (vT < 1.0) d = textureGrad(uDark, vA, ax, ay);
    if (vT > 0.0) n = textureGrad(uDark, vB, bx, by);
  } else {
    if (vT < 1.0) d = textureGrad(uDay, vA, ax, ay);
    if (vT > 0.0) {
      n = textureGrad(uDay, vB, bx, by);
      // the night pictures carry a scorched outline: dark pixels close to the edge are let go
      float inside = smoothstep(0.62, 0.97, textureLod(uDay, vB, 4.0).a);
      n.a *= mix(smoothstep(0.03, 0.2, max(n.r, max(n.g, n.b))), 1.0, inside);
    }
  }
  float alpha = mix(d.a, n.a, vT);
  // solid petals and soft edges are drawn in two passes, see makeFlowers
  #ifdef SOLID
  if (alpha < 0.75) discard;
  #else
  if (alpha < 0.35 || alpha >= 0.75) discard;
  #endif
  vec3 day = d.rgb * vec3(0.5, 0.52, 0.66); // before they light up: real petals under the moon
  vec3 lit = n.rgb * (1.0 + 1.15 * vGlow * (1.0 + uPulse));
  vec3 night = moonlit(lit) + n.rgb * n.rgb * 0.45; // squared: deep petals stay deep, veins shine
  vec3 col = mix(day, night, vT);
  col *= mix(0.45, 1.0, smoothstep(0.0, 0.45, vLow)); // stems stand in the shade of their neighbours
  col *= 1.0 + vWave * 1.1;
  gl_FragColor = vec4(col, smoothstep(0.35, 0.75, alpha));
}`

export const GRASS_VS = /* glsl */ `
${WIND}
uniform float uGrow, uFade, uRipple;
uniform vec3 uMoonDir;
attribute vec4 aRoot, aShape; // root xyz + facing; height, width, lean, colour family
varying float vK, vKind, vLight, vBack, vWave;
void main() {
  float r = length(aRoot.xz);
  float grow = smoothstep(0.0, 1.0, (uGrow - 0.2 - r * 0.7 - fract(aRoot.w * 7.3) * 0.7) / 1.2) * uFade;
  float k = position.y, h = aShape.x * grow, lean = aShape.z;
  float fwd = lean * k * k * h, up = h * k * (1.0 - 0.3 * lean * k);
  float wide = aShape.y * pow(max(1.0 - k, 1e-4), 0.6) * (k > 0.999 ? 0.0 : 1.0);
  vec3 dir = vec3(cos(aRoot.w), 0.0, sin(aRoot.w)), side = vec3(-dir.z, 0.0, dir.x);
  vec3 p = aRoot.xyz + side * position.x * wide + dir * fwd + vec3(0.0, up, 0.0);
  vec2 off = windAt(aRoot.xz, k, 0.45 * h, uTime);
  p.xz += off;
  p.y -= dot(off, off) * 0.4;
  vec3 n = normalize(mat3(modelMatrix) * cross(side, normalize(dir * 2.0 * lean * k + vec3(0.0, 1.0, 0.0))));
  vec4 w = modelMatrix * vec4(p, 1.0);
  vLight = 0.35 + 0.65 * abs(dot(n, uMoonDir));
  vBack = pow(max(dot(normalize(w.xyz - cameraPosition), uMoonDir), 1e-4), 4.0);
  float front = r - uRipple * 1.9 + 0.2;
  vWave = exp(-front * front * 7.0) * smoothstep(2.6, 1.2, uRipple);
  vK = k;
  vKind = aShape.w;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

export const GRASS_FS = /* glsl */ `
uniform float uLit;
uniform vec3 uGlow;
varying float vK, vKind, vLight, vBack, vWave;
void main() {
  float f = floor(vKind), v = fract(vKind);
  vec3 mid = f < 0.5 ? vec3(0.27, 0.5, 0.13) : f < 1.5 ? vec3(0.45, 0.56, 0.17) : f < 2.5 ? vec3(0.2, 0.44, 0.24) : f < 3.5 ? vec3(0.36, 0.52, 0.16) : vec3(0.66, 0.57, 0.33);
  mid *= 0.85 + 0.3 * v;
  vec3 tip = mix(mid * 1.25, vec3(0.78, 0.72, 0.42), f > 3.5 ? 0.5 : 0.18);
  vec3 col = mix(vec3(0.07, 0.11, 0.04), mid, smoothstep(0.0, 0.45, vK));
  col = mix(col, tip, smoothstep(0.55, 1.0, vK));
  col = pow(max(col, vec3(1e-4)), vec3(2.2));
  col *= mix(0.28, 1.0, pow(max(vK, 1e-4), 0.55)) * (0.4 + 0.75 * vLight);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  vec3 night = mix(col, vec3(l), 0.3) * vec3(0.5, 0.62, 0.95);       // moonlight
  night += col * uGlow * uLit * (0.5 + 1.3 * vWave);                  // light spilling from the flowers
  night += vec3(0.42, 0.52, 0.75) * vBack * vK * 0.35;                // the moon through the blades
  gl_FragColor = vec4(night, 1.0);
}`

export const FLY_VS = /* glsl */ `
uniform float uTime, uLit, uFade, uPx, uHeart;
uniform vec3 uRight, uUp;
attribute vec4 aS;
attribute vec3 aHeart; // x, y on the heart; z = 1 when this one joins it
varying float vA, vPink;
void main() {
  float t = uTime;
  vec3 p = position + vec3(sin(t * (0.3 + aS.x * 0.4) + aS.y * 40.0) * 0.35, sin(t * (0.5 + aS.z * 0.5) + aS.x * 20.0) * 0.18, cos(t * (0.35 + aS.y * 0.3) + aS.z * 30.0) * 0.35);
  vec4 w = modelMatrix * vec4(p, 1.0);
  // after a tap some of them gather into a heart above the garden, then wander off again
  float g = aHeart.z * smoothstep(0.3 + aS.x * 0.8, 1.7 + aS.x * 0.8, uHeart) * (1.0 - smoothstep(5.2 + aS.y, 7.0 + aS.y, uHeart));
  vec3 centre = (modelMatrix * vec4(0.0, 2.35, 0.0, 1.0)).xyz;
  float beat = 1.0 + 0.06 * sin(t * 3.4);
  vec3 goal = centre + (uRight * aHeart.x + uUp * aHeart.y) * beat + vec3(sin(t * 2.1 + aS.x * 50.0), sin(t * 1.7 + aS.y * 50.0), 0.0) * 0.012;
  float turn = aS.z * 6.2832 + g * 4.0;
  w.xyz = mix(w.xyz, goal, g) + (uRight * cos(turn) + uUp * sin(turn)) * sin(g * 3.1416) * (0.3 + aS.x * 0.4);
  vec4 mv = viewMatrix * w;
  float blink = pow(max(0.0, sin(t * (1.2 + aS.w * 1.6) + aS.x * 60.0)), 3.0);
  vA = uLit * uFade * mix(0.12 + 0.88 * blink, 0.85, g);
  vPink = g;
  gl_PointSize = min((1.6 + aS.z * 2.0) * uPx * 14.0 / -mv.z, 12.0 * uPx);
  gl_Position = projectionMatrix * mv;
}`

export const FLY_FS = /* glsl */ `
varying float vA, vPink;
void main() {
  float core = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
  gl_FragColor = vec4(mix(vec3(1.0, 0.86, 0.38), vec3(1.0, 0.5, 0.64), vPink) * core * core * vA * 5.0, 1.0);
}`
