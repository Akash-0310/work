// GLSL of the code sculptures: a WebGL port of FORM//FLUX's engine/glyphs.py,
// engine/lighting.py, engine/particles.py and the sheet pass of engine/renderer.py
// (https://github.com/Sxnjiq/formflux, MIT, see LICENSE-formflux.txt).
// Everything runs in the sculpture's own space, so it can turn under a fixed light.
// The posed sheets live in one float texture: xyz per vertex, w = how free it is.

const COMMON = /* glsl */ `
uniform sampler2D u_pos;
uniform float u_posW;

vec4 vertexAt(float i) {
    float y = floor(i / u_posW);
    return texelFetch(u_pos, ivec2(int(i - y * u_posW), int(y)), 0);
}

float sm(float a, float b, float x) {   // smooth() of the original, edges in any order
    float k = clamp((x - a) / (b - a), 0.0, 1.0);
    return k * k * (3.0 - 2.0 * k);
}
`

// One texel per character: where it is, how it lies and how it is lit, worked out
// once per frame. The quads (drawn for the screen and again for the lake's mirror)
// only read the result, instead of repeating all of this for each of their corners.
export const RESOLVE_VS = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`

export const RESOLVE_FS = /* glsl */ `
${COMMON}
layout(location = 0) out vec4 o_pos;    // centre, character
layout(location = 1) out vec4 o_right;  // sides of the quad, alpha
layout(location = 2) out vec4 o_up;
layout(location = 3) out vec4 o_color;
uniform sampler2D u_corner, u_weight, u_a, u_b, u_c;
uniform float u_count;
uniform mat4 u_modelView, u_projection;
vec4 a_corner;   // the 4 vertices around the character
vec4 a_weight;   // and their bilinear weights
vec4 a_a;        // scale, char, part, seed
vec4 a_b;        // birth, tone, release, typed x (pixels)
vec4 a_c;        // gain, rest spacing along u and v, -

uniform sampler2D u_shadow;
uniform mat4 u_lightVP;
uniform float u_shadowOn;
uniform vec3 u_eye, u_key;
uniform vec4 u_gain;       // key, ambient, rim, through
uniform float u_time, u_cell, u_life, u_fade, u_boost, u_cycle, u_nearOn;
uniform vec3 u_palette[48]; // shade, deep, pale of every part
uniform float u_ramped[16];
uniform vec2 u_swap;
uniform float u_dense[8], u_sparse[8], u_ramp[8];
uniform float u_lettersOnly;
uniform vec3 u_srcBase, u_srcRight;
uniform float u_srcScale;
uniform sampler2D u_depth;  // view depth of the dark sheets, minus u_zRef
uniform float u_zRef, u_scale, u_hollow;

const float FLIGHT = 0.95;  // seconds from the typed line to the surface

float hash(float x) { return fract(sin(x * 91.345) * 47453.5453); }

// cheap divergence-free wind used for loose characters
vec3 curl(vec3 p, float t) {
    return vec3(sin(1.7 * p.y + t) + cos(2.3 * p.z - t),
                sin(1.9 * p.z + t) + cos(1.5 * p.x + t),
                sin(2.1 * p.x - t) + cos(1.8 * p.y + t));
}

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

// view depth in the sculpture's own units, the units the original's tolerances are in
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

void hide() { o_pos = o_right = o_up = o_color = vec4(0.0); }

vec3 display(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }   // the original writes straight to the screen

void main() {
    ivec2 cell = ivec2(gl_FragCoord.xy);
    if (float(cell.y) * u_posW + float(cell.x) >= u_count) { hide(); return; }
    a_corner = texelFetch(u_corner, cell, 0);
    a_weight = texelFetch(u_weight, cell, 0);
    a_a = texelFetch(u_a, cell, 0);
    a_b = texelFetch(u_b, cell, 0);
    a_c = texelFetch(u_c, cell, 0);
    float seed = a_a.w, birth = a_b.x, t = u_time;
    // fly each character from where it is typed to its home on the surface
    float k = clamp((t - birth) / FLIGHT, 0.0, 1.0);
    if (k <= 0.0) { hide(); return; }

    vec4 q0 = vertexAt(a_corner.x), q1 = vertexAt(a_corner.y);
    vec4 q2 = vertexAt(a_corner.z), q3 = vertexAt(a_corner.w);
    vec3 p0 = q0.xyz, p1 = q1.xyz, p2 = q2.xyz, p3 = q3.xyz;
    vec3 home = p0 * a_weight.x + p1 * a_weight.y + p2 * a_weight.z + p3 * a_weight.w;
    float free = q0.w * a_weight.x + q1.w * a_weight.y + q2.w * a_weight.z + q3.w * a_weight.w;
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

    // last word on brightness and freedom (Episode.finish / tint)
    float gain = a_c.x;
    float scale = a_a.x;
    if (u_nearOn > 0.5 && a_c.y > 0.0) {      // characters keep the scale of their surface
        float su = clamp(length(du) / a_c.y, 0.0, 1.0);
        float sv = clamp(length(dv) / a_c.z, 0.0, 1.0);
        float closeness = sqrt(su * sv);
        scale *= closeness * step(0.03, closeness);
        gain *= mix(0.62, 1.0, closeness);
        if (scale <= 0.0) { hide(); return; }
    }
    gain *= 1.0 + 0.22 * free;               // airborne petals catch light
    loose = max(loose, 0.40 * free);

    float tone = max(a_b.y, 0.0);
    vec3 V = normalize(u_eye - pos);
    if (dot(N, V) < 0.0) { N = -N; T = -T; }     // never mirrored
    float facing = dot(N, V);

    // lie on the surface, leaning slightly towards the reader
    vec3 N2 = normalize(mix(N, V, mix(0.38, 0.85, loose)));
    vec3 T2 = T - N2 * dot(T, N2);
    T2 = length(T2) > 1e-6 ? normalize(T2) : normalize(cross(N2, vec3(0.0, 1.0, 0.1)));
    vec3 B2 = cross(N2, T2);

    vec4 clip = u_projection * u_modelView * vec4(pos, 1.0);
    vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
    float z = -(u_modelView * vec4(pos, 1.0)).z / u_scale;
    vec2 perUnit = 0.5 * vec2(u_projection[0][0], u_projection[1][1]) / max(z, 0.1);

    // whole characters are hidden, never cut
    float seen = 0.0;
    vec2 reach = scale * 0.32 * perUnit;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++)
        seen += step(z - 0.009 - 0.016 * (1.0 - facing), sheetDepth(uv + vec2(i, j) * reach));
    seen = smoothstep(3.5, 7.0, seen);

    // one light sample per character
    vec3 L = normalize(u_key);
    float nl = dot(N, L);
    float sh = shadow(pos, N * sign(nl));
    float ao = cavity(uv, z, 0.17 * u_hollow * perUnit);
    float key = max(nl, 0.0) * sh + u_gain.w * max(-nl, 0.0) * (0.4 + 0.6 * sh);
    float rim = pow(max(1.0 - facing, 0.0), 2.5) * (0.35 + 0.65 * sh);
    float lit = (u_gain.y + u_gain.x * key + u_gain.z * rim) * mix(0.26, 1.0, ao * ao);
    lit = mix(lit, 0.70, loose);

    // shimmer and rare re-typed characters
    float beat = sin(t * (1.5 + 3.0 * seed) + seed * 80.0);
    float spark = pow(max(beat, 0.0), 24.0) * step(0.86, hash(seed * 7.0));
    float ch = a_a.y;
    int pick = int(hash(seed * 3.1) * 8.0);
    int part = int(a_a.z + 0.5);
    if (loose < 0.5) {
        if (lit > 1.02 && seed > u_swap.x) ch = u_dense[pick];
        if (lit < 0.20 && seed > u_swap.y) ch = u_sparse[pick];
    }
    if (u_ramped[part] > 0.5) {                // light picks the character
        // from the slope alone: shadows never make characters flicker
        float slope = u_gain.y + u_gain.x * max(nl, -0.35 * nl);
        float level = (slope * gain - 0.22) * 8.4 + (seed - 0.5) * 1.5;
        ch = u_ramp[int(clamp(level, 0.0, 7.0))];
    }
    float tick = floor(t * 9.0 + seed * 9.0);
    if (hash(tick * 0.17 + seed * 13.0) > 1.0 - 0.015 * u_life)
        ch = u_lettersOnly > 0.5 ? u_dense[int(hash(tick + seed) * 7.99)] : 1.0 + floor(hash(tick + seed) * 93.0);

    int m = part * 3;
    vec3 body = mix(u_palette[m + 1], u_palette[m + 2], tone);
    vec3 color = mix(u_palette[m], body, smoothstep(0.05, 0.75, lit));
    color *= (0.30 + 1.05 * lit) * (1.0 + min(a_b.y, 0.0));   // tone < 0: dark
    color = mix(color, vec3(dot(color, vec3(0.33))) * 1.5, 0.22 * smoothstep(0.9, 1.5, lit));
    // rows seen edge-on overlap: share their light
    color *= mix(clamp(facing * 1.5, 0.30, 1.0), 1.0, loose);
    color *= gain * (1.0 + 1.6 * spark * u_life) * u_boost;

    float size = scale * u_cell * mix(0.92, 1.10, smoothstep(0.2, 1.1, lit));
    alpha *= seen * smoothstep(0.02, 0.22, facing + loose) * u_fade;
    if (alpha < 0.004) { hide(); return; }
    color = display(color);
    // a NaN here would spread through the bloom over the whole screen
    if (any(isnan(color)) || isnan(alpha)) { hide(); return; }
    o_pos = vec4(pos + V * 0.012, ch);
    o_right = vec4(T2 * size, alpha);
    o_up = vec4(B2 * size, 0.0);
    o_color = vec4(min(color, vec3(8.0)), 1.0);
}
`

export const LETTER_VS = /* glsl */ `
uniform highp sampler2D u_rPos, u_rRight, u_rUp, u_rColor;
uniform float u_posW;
varying vec2 v_uv;
varying vec4 v_color;
void main() {
    int w = int(u_posW);
    ivec2 at = ivec2(gl_InstanceID % w, gl_InstanceID / w);
    vec4 right = texelFetch(u_rRight, at, 0);
    if (right.w < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); v_color = vec4(0.0); v_uv = vec2(0.0); return; }
    vec4 pos = texelFetch(u_rPos, at, 0);
    vec3 world = pos.xyz + right.xyz * position.x + texelFetch(u_rUp, at, 0).xyz * position.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
    // the character's cell in a 16 x 6 atlas
    float ch = floor(pos.w + 0.5);
    vec2 cell = vec2(mod(ch, 16.0), floor(ch / 16.0));
    vec2 inCell = vec2(position.x + 0.5, 0.5 - position.y);
    v_uv = vec2((cell.x + inCell.x) / 16.0, 1.0 - (cell.y + inCell.y) / 6.0);
    v_color = vec4(texelFetch(u_rColor, at, 0).rgb, right.w);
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

// The sheets: position.x is the vertex index into the pose texture.
const SHEET_HEAD = /* glsl */ `
${COMMON}
attribute float a_birth;
attribute float a_part;
uniform float u_time;
uniform vec2 u_settle;
varying float v_solid;
`

// Dark sheets hide whatever lies behind the characters.
export const SHEET_VS = /* glsl */ `
${SHEET_HEAD}
varying vec3 v_pos;
varying float v_part;
void main() {
    vec3 p = vertexAt(position.x).xyz;
    v_pos = p;
    v_solid = sm(u_settle.x, u_settle.y, u_time - a_birth);   // when a new surface starts hiding things
    v_part = a_part;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`

export const SHEET_FS = /* glsl */ `
uniform vec3 u_palette[48];
uniform float u_relief[16];
uniform vec3 u_key, u_eye;
uniform float u_fill, u_fade;
varying vec3 v_pos;
varying float v_solid;
varying float v_part;
void main() {
    if (v_solid < 0.5 || u_fade < 0.01) discard;
    vec3 c = cross(dFdx(v_pos), dFdy(v_pos));
    float len = length(c);
    vec3 n = len > 1e-12 ? c / len : vec3(0.0, 1.0, 0.0);   // tips taper to a point
    vec3 key = normalize(u_key);
    float l = 0.25 + 0.75 * abs(dot(n, key));
    int p = int(v_part + 0.5);
    vec3 tint = u_palette[p * 3] * u_fill * l;
    // lit cloth under the characters, so large ones keep the volume
    vec3 toEye = normalize(u_eye - v_pos);
    if (dot(n, toEye) < 0.0) n = -n;
    float lit = max(dot(n, key), 0.0);
    float edge = 1.0 - max(dot(n, toEye), 0.0);
    vec3 cloth = mix(u_palette[p * 3], u_palette[p * 3 + 1], lit);
    tint += cloth * u_relief[p] * (0.10 + lit + 0.5 * edge * edge * edge);
    gl_FragColor = vec4(pow(tint, vec3(2.2)), 1.0);
}
`

// The sheets' view depth, for the hidden-character test and the fold shading.
export const DEPTH_VS = /* glsl */ `
${SHEET_HEAD}
uniform float u_scale, u_zRef;
varying float v_z;
void main() {
    vec4 view = modelViewMatrix * vec4(vertexAt(position.x).xyz, 1.0);
    v_solid = sm(u_settle.x, u_settle.y, u_time - a_birth);
    v_z = -view.z / u_scale - u_zRef;
    gl_Position = projectionMatrix * view;
}
`

export const DEPTH_FS = /* glsl */ `
varying float v_solid;
varying float v_z;
void main() { if (v_solid < 0.5) discard; gl_FragColor = vec4(v_z, 0.0, 0.0, 1.0); }
`

// The same sheets seen from the key light, for the shadow map.
export const SHADOW_VS = /* glsl */ `
${SHEET_HEAD}
uniform mat4 u_lightVP;
void main() {
    v_solid = sm(u_settle.x, u_settle.y, u_time - a_birth);
    gl_Position = u_lightVP * vec4(vertexAt(position.x).xyz, 1.0);
}
`

export const SHADOW_FS = /* glsl */ `
varying float v_solid;
void main() { if (v_solid < 0.5) discard; gl_FragColor = vec4(1.0); }
`
