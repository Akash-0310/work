// GLSL of the code rose: a WebGL port of FORM//FLUX's engine/glyphs.py,
// engine/lighting.py, engine/particles.py and the sheet pass of engine/renderer.py
// (https://github.com/Sxnjiq/formflux, MIT, see LICENSE-formflux.txt).
// Everything runs in the rose's own space, so the flower can turn under a fixed light.

const COMMON = /* glsl */ `
uniform sampler2D u_pos;   // the posed sheets, one vertex per texel
uniform float u_posW;

vec3 vertexAt(float i) {
    float y = floor(i / u_posW);
    return texelFetch(u_pos, ivec2(int(i - y * u_posW), int(y)), 0).xyz;
}

float sm(float a, float b, float x) {   // smooth() of the original, edges in any order
    float k = clamp((x - a) / (b - a), 0.0, 1.0);
    return k * k * (3.0 - 2.0 * k);
}

float hash(float x) { return fract(sin(x * 91.345) * 47453.5453); }

// cheap divergence-free wind used for loose characters
vec3 curl(vec3 p, float t) {
    return vec3(sin(1.7 * p.y + t) + cos(2.3 * p.z - t),
                sin(1.9 * p.z + t) + cos(1.5 * p.x + t),
                sin(2.1 * p.x - t) + cos(1.8 * p.y + t));
}

// sRGB to linear: the original writes its colours straight to the screen
vec3 display(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
`

export const LETTER_VS = /* glsl */ `
${COMMON}
attribute vec4 a_corner;   // the 4 vertices around the character
attribute vec4 a_weight;   // and their bilinear weights
attribute vec4 a_a;        // scale, char, part, seed
attribute vec4 a_b;        // birth, tone, release, typed x (pixels)

uniform sampler2D u_shadow;
uniform mat4 u_lightVP;
uniform float u_shadowOn;
uniform vec3 u_eye, u_key;
uniform vec4 u_gain;       // key, ambient, rim, through
uniform float u_time, u_cell, u_life, u_fade, u_boost, u_cycle;
uniform vec3 u_palette[6]; // shade, deep, pale of petal, then of leaf
uniform float u_lift[4];
uniform vec2 u_swap;
uniform float u_dense[8], u_sparse[8];
uniform vec3 u_srcBase, u_srcRight;
uniform float u_srcScale;
uniform sampler2D u_depth;  // view depth of the dark sheets, minus u_zRef
uniform float u_zRef, u_scale, u_hollow;

varying vec2 v_uv;
varying vec4 v_color;

const float FLIGHT = 0.95;  // seconds from the typed line to the surface

float shadow(vec3 p, vec3 n) {
    if (u_shadowOn < 0.5) return 1.0;
    vec4 q = u_lightVP * vec4(p + n * 0.03, 1.0);
    vec3 s = q.xyz * 0.5 + 0.5;
    float sum = 0.0;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
        float d = textureLod(u_shadow, s.xy + vec2(i, j) * 0.004, 0.0).r;
        sum += step(s.z - 0.006, d);
    }
    return sum / 9.0;
}

// view depth in the rose's own units, the units the original's tolerances are in
float sheetDepth(vec2 uv) { return textureLod(u_depth, uv, 0.0).r + u_zRef; }

// screen-space occlusion around one character
float cavity(vec2 uv, float z, vec2 radius) {
    if (u_hollow <= 0.0) return 1.0;
    float sum = 0.0;
    for (int i = 0; i < 16; i++) {
        float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 16.0);
        float gap = z - sheetDepth(uv + vec2(cos(a), sin(a)) * r * radius);
        sum += smoothstep(0.03, 0.18, gap) * (1.0 - smoothstep(0.5, 1.4, gap));
    }
    return 1.0 - sum / 16.0;
}

// detach characters: they peel off, rise and dissolve
vec3 drift(float age, vec3 home, vec3 normal, float seed, float t) {
    float a = max(age, 0.0);
    vec3 push = normal * (0.25 * a + 0.05 * a * a);
    vec3 rise = vec3(0.0, 0.16, 0.0) * pow(a, 1.5);
    vec3 wind = 0.10 * a * curl(home * 1.6 + seed * 3.0, 0.6 * t);
    return home + push + rise + wind;
}

void hide() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); v_color = vec4(0.0); v_uv = vec2(0.0); }

void main() {
    float seed = a_a.w, birth = a_b.x, t = u_time;
    // fly each character from where it is typed to its home on the surface
    float k = clamp((t - birth) / FLIGHT, 0.0, 1.0);
    if (k <= 0.0) { hide(); return; }

    vec3 p0 = vertexAt(a_corner.x), p1 = vertexAt(a_corner.y);
    vec3 p2 = vertexAt(a_corner.z), p3 = vertexAt(a_corner.w);
    vec3 home = p0 * a_weight.x + p1 * a_weight.y + p2 * a_weight.z + p3 * a_weight.w;
    float fu = a_weight.z + a_weight.w, fv = a_weight.y + a_weight.w;
    vec3 du = mix(p2 - p0, p3 - p1, fv);
    vec3 dv = mix(p1 - p0, p3 - p2, fu);
    vec3 T = length(du) > 1e-9 ? normalize(du) : vec3(1.0, 0.0, 0.0);
    vec3 n = cross(du, dv);
    vec3 N = length(n) > 1e-12 ? normalize(n) : normalize(cross(T, vec3(0.0, 0.0, 1.0)) + 1e-4);

    float ease = 1.0 - pow(1.0 - k, 3.0);
    float arc = sin(3.14159265 * k) * (0.02 + 0.14 * seed);
    // one in five crosses the screen, the rest condense nearby
    vec3 near = home + 0.13 * curl(home * 1.3 + seed * 9.0, t);
    vec3 source = u_srcBase + u_srcRight * (a_b.w - 540.0) * u_srcScale;
    vec3 start = seed < 0.2 ? source : near;
    vec3 pos = start + (home - start) * ease + arc * curl(home * 1.3 + seed * 2.0, t);
    float glow = seed < 0.2 ? 0.40 : 0.03;
    float alpha = sm(0.0, 0.3, k) * mix(glow, 1.0, pow(k, 7.0));

    // a few drift away now and then, and come back
    float age = -1.0;
    if (a_b.z > 0.0 && t > a_b.z) age = mod(t - a_b.z, u_cycle);
    bool away = age > 0.0 && age < 3.5;
    if (away) pos = drift(age, pos, N, seed, t);
    alpha *= age > 3.5 ? sm(3.6, 4.3, age) : (age > 0.0 ? sm(3.4, 1.2, age) : 1.0);
    float loose = away ? sm(0.0, 0.5, age) : 1.0 - sm(0.7, 1.0, k);

    float tone = max(a_b.y, 0.0);
    vec3 V = normalize(u_eye - pos);
    if (dot(N, V) < 0.0) { N = -N; T = -T; }     // never mirrored
    float facing = dot(N, V);

    // lie on the surface, leaning slightly towards the reader
    vec3 N2 = normalize(mix(N, V, mix(0.38, 0.85, loose)));
    vec3 T2 = T - N2 * dot(T, N2);
    T2 = length(T2) > 1e-6 ? normalize(T2) : normalize(cross(N2, vec3(0.0, 1.0, 0.1)));
    vec3 B2 = cross(N2, T2);

    vec4 clip = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
    float z = -(modelViewMatrix * vec4(pos, 1.0)).z / u_scale;
    vec2 perUnit = 0.5 * vec2(projectionMatrix[0][0], projectionMatrix[1][1]) / max(z, 0.1);

    // whole characters are hidden, never cut
    float seen = 0.0;
    vec2 reach = a_a.x * 0.32 * perUnit;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++)
        seen += step(z - 0.009 - 0.016 * (1.0 - facing), sheetDepth(uv + vec2(i, j) * reach));
    seen = smoothstep(3.5, 7.0, seen);

    // one light sample per character
    vec3 L = normalize(u_key);
    float nl = dot(N, L);
    float sh = shadow(pos, N * sign(nl));
    float key = max(nl, 0.0) * sh + u_gain.w * max(-nl, 0.0) * (0.4 + 0.6 * sh);
    float rim = pow(max(1.0 - facing, 0.0), 2.5) * (0.35 + 0.65 * sh);
    float ao = cavity(uv, z, 0.17 * u_hollow * perUnit);
    float lit = (u_gain.y + u_gain.x * key + u_gain.z * rim) * mix(0.26, 1.0, ao * ao);
    lit = mix(lit, 0.70, loose);

    // shimmer and rare re-typed characters
    float beat = sin(t * (1.5 + 3.0 * seed) + seed * 80.0);
    float spark = pow(max(beat, 0.0), 24.0) * step(0.86, hash(seed * 7.0));
    float ch = a_a.y;
    int pick = int(hash(seed * 3.1) * 8.0);
    if (loose < 0.5) {
        if (lit > 1.02 && seed > u_swap.x) ch = u_dense[pick];
        if (lit < 0.20 && seed > u_swap.y) ch = u_sparse[pick];
    }
    float tick = floor(t * 9.0 + seed * 9.0);
    if (hash(tick * 0.17 + seed * 13.0) > 1.0 - 0.015 * u_life)
        ch = 1.0 + floor(hash(tick + seed) * 93.0);

    int part = int(a_a.z + 0.5);
    int m = part == 0 ? 0 : 3;
    vec3 body = mix(u_palette[m + 1], u_palette[m + 2], tone);
    vec3 color = mix(u_palette[m], body, smoothstep(0.05, 0.75, lit));
    color *= 0.30 + 1.05 * lit;
    color = mix(color, vec3(dot(color, vec3(0.33))) * 1.5, 0.22 * smoothstep(0.9, 1.5, lit));
    // rows seen edge-on overlap: share their light
    color *= mix(clamp(facing * 1.5, 0.30, 1.0), 1.0, loose);
    color *= u_lift[part] * (1.0 + 1.6 * spark * u_life) * u_boost;

    float size = a_a.x * u_cell * mix(0.92, 1.10, smoothstep(0.2, 1.1, lit));
    vec3 world = pos + V * 0.012 + (T2 * position.x + B2 * position.y) * size;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
    alpha *= seen * smoothstep(0.02, 0.22, facing + loose) * u_fade;
    if (alpha < 0.004) { hide(); return; }

    // the character's cell in a 16 x 6 atlas
    vec2 cell = vec2(mod(ch, 16.0), floor(ch / 16.0));
    vec2 inCell = vec2(position.x + 0.5, 0.5 - position.y);
    v_uv = vec2((cell.x + inCell.x) / 16.0, 1.0 - (cell.y + inCell.y) / 6.0);
    color = display(color);
    // a NaN here would spread through the bloom over the whole screen
    if (any(isnan(color)) || isnan(alpha)) { hide(); return; }
    v_color = vec4(min(color, vec3(8.0)), alpha);
}
`

export const LETTER_FS = /* glsl */ `
uniform sampler2D u_atlas;
varying vec2 v_uv;
varying vec4 v_color;
void main() {
    float ink = texture2D(u_atlas, v_uv, -0.6).r;
    gl_FragColor = vec4(v_color.rgb * v_color.a * ink, 1.0);
}
`

// Dark sheets hide whatever lies behind the characters.
export const SHEET_VS = /* glsl */ `
attribute float a_birth;
attribute float a_part;
uniform float u_time;
varying vec3 v_pos;
varying float v_solid;
varying float v_part;
float sm(float a, float b, float x) { float k = clamp((x - a) / (b - a), 0.0, 1.0); return k * k * (3.0 - 2.0 * k); }
void main() {
    v_pos = position;
    v_solid = sm(0.45, 0.80, u_time - a_birth);   // when a new surface starts hiding things
    v_part = a_part;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

export const SHEET_FS = /* glsl */ `
uniform vec3 u_shade[2];
uniform vec3 u_key;
uniform float u_fill, u_fade;
varying vec3 v_pos;
varying float v_solid;
varying float v_part;
void main() {
    if (v_solid < 0.5 || u_fade < 0.01) discard;
    vec3 c = cross(dFdx(v_pos), dFdy(v_pos));
    float len = length(c);
    vec3 n = len > 1e-12 ? c / len : vec3(0.0, 1.0, 0.0);   // tips and stem ends taper to a point
    float l = 0.25 + 0.75 * abs(dot(n, normalize(u_key)));
    vec3 tint = u_shade[v_part < 0.5 ? 0 : 1] * u_fill * l;
    gl_FragColor = vec4(pow(tint, vec3(2.2)), 1.0);
}
`

// The same sheets seen from the key light, for the shadow map.
export const SHADOW_VS = /* glsl */ `
attribute float a_birth;
uniform float u_time;
uniform mat4 u_lightVP;
varying float v_solid;
float sm(float a, float b, float x) { float k = clamp((x - a) / (b - a), 0.0, 1.0); return k * k * (3.0 - 2.0 * k); }
void main() {
    v_solid = sm(0.45, 0.80, u_time - a_birth);
    gl_Position = u_lightVP * vec4(position, 1.0);
}
`

export const SHADOW_FS = /* glsl */ `
varying float v_solid;
void main() { if (v_solid < 0.5) discard; gl_FragColor = vec4(1.0); }
`

// The sheets' view depth, for the hidden-character test and the fold shading.
export const DEPTH_VS = /* glsl */ `
attribute float a_birth;
uniform float u_time, u_scale, u_zRef;
varying float v_solid;
varying float v_z;
float sm(float a, float b, float x) { float k = clamp((x - a) / (b - a), 0.0, 1.0); return k * k * (3.0 - 2.0 * k); }
void main() {
    v_solid = sm(0.45, 0.80, u_time - a_birth);
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    v_z = -view.z / u_scale - u_zRef;
    gl_Position = projectionMatrix * view;
}
`

export const DEPTH_FS = /* glsl */ `
varying float v_solid;
varying float v_z;
void main() { if (v_solid < 0.5) discard; gl_FragColor = vec4(v_z, 0.0, 0.0, 1.0); }
`
