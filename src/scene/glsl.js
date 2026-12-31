import * as THREE from 'three'

/** 256 x 256 random values: red is the tile, green the same tile shifted by (37, 17). */
function noiseTexture() {
  const N = 256
  const r = new Uint8Array(N * N)
  let seed = 4242
  for (let i = 0; i < r.length; i++) {
    seed = (seed * 16807) % 2147483647
    r[i] = (seed / 2147483647) * 256
  }
  const data = new Uint8Array(N * N * 2)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      data[(y * N + x) * 2] = r[y * N + x]
      data[(y * N + x) * 2 + 1] = r[((y + 17) % N) * N + ((x + 37) % N)]
    }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

/** Every material that includes NOISE needs this in its uniforms: `uNoise: noiseUniform`. */
export const noiseUniform = { value: noiseTexture() }

export const NOISE = /* glsl */ `
uniform sampler2D uNoise;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
// value noise read from a small texture (see noiseTexture): one lookup where the
// arithmetic version hashed 4 or 8 lattice corners for every pixel
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  return texture2D(uNoise, (i + f*f*(3.0-2.0*f) + 0.5) / 256.0).r;
}
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p);
  vec3 u = f*f*(3.0-2.0*f);
  // slices along z are the same tile shifted; green holds the next slice
  vec2 rg = texture2D(uNoise, (i.xy + vec2(37.0, 17.0) * i.z + u.xy + 0.5) / 256.0).rg;
  return mix(rg.r, rg.g, u.z);
}
float fbm(vec2 p){ float s = 0.0, a = 0.5; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= 0.5; } return s; }
float fbm3lite(vec3 p){ float s = 0.0, a = 0.5; for(int i=0;i<3;i++){ s += a*vnoise3(p); p = p*2.02 + 11.7; a *= 0.5; } return s / 0.875; }
float fbm3(vec3 p){ float s = 0.0, a = 0.5; for(int i=0;i<5;i++){ s += a*vnoise3(p); p = p*2.02 + 11.7; a *= 0.5; } return s; }
`
