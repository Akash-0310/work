import * as THREE from 'three'

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * Surface positions for one petal in its local frame:
 *   grows along +Y, outward from the flower axis is +Z, the axis is toward -Z.
 * p = { L, W, cup, curl, curlStart, roll, ruffle, seed, shape }
 */
function petalPositions(p, nu, nv) {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3)
  // 1. centreline in the YZ plane, bending outward as it rises (tip curl)
  const steps = nv * 2
  const cl = []
  let y = 0
  let z = 0
  const ds = p.L / steps
  for (let j = 0; j <= steps; j++) {
    const v = j / steps
    const k = Math.max(0, (v - p.curlStart) / (1 - p.curlStart))
    const a = p.lean * v + p.curl * k * k
    cl.push([y, z, a])
    y += Math.cos(a) * ds
    z += Math.sin(a) * ds
  }
  const sampleCl = (v) => {
    const f = Math.min(steps, Math.max(0, v * steps))
    const i = Math.min(steps - 1, Math.floor(f))
    const t = f - i
    const A = cl[i]
    const B = cl[i + 1]
    return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]
  }

  let o = 0
  for (let j = 0; j <= nv; j++) {
    const v = j / nv
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1
      let half
      let vv = v
      if (p.shape === 'sepal') {
        half = (p.W / 2) * Math.pow(Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.1)), 0.7) * Math.pow(1 - v, 0.45)
      } else {
        // broad rounded rose petal with a narrow claw at the base
        const rise = Math.pow(Math.sin(Math.min(v / 0.66, 1) * Math.PI * 0.5), 0.85)
        const top = v > 0.66 ? 1 - 0.32 * Math.pow((v - 0.66) / 0.34, 2) : 1
        half = (p.W / 2) * (0.14 + 0.86 * rise) * top
        // rounded top edge + tiny heart notch at the centre
        vv = v * (1 - 0.12 * u * u) * (1 - 0.035 * Math.exp(-u * u * 40) * smooth(0.8, 1, v))
      }
      const x = u * half
      const [cy, cz, a] = sampleCl(vv)
      const nx = Math.abs(u)
      // cup: edges fold toward the flower axis (−normal), strongest low on the petal
      const cupOff = (-p.cup * (x * x)) / Math.max(0.05, p.W * 0.5) * (1 - 0.55 * v)
      // reflexed margins: edges roll back outward near the top
      const rollOff = p.roll * Math.pow(nx, 2.6) * smooth(0.35, 1, v) * p.W * 0.32
      // soft ruffles along the rim
      const ruf =
        p.ruffle * p.W * 0.045 * (Math.sin(u * 6.5 + p.seed * 12.9) + 0.5 * Math.sin(u * 13 + p.seed * 4.1)) * Math.pow(v, 2.5)
      const off = cupOff + rollOff + ruf
      pos[o++] = x
      pos[o++] = cy - Math.sin(a) * off
      pos[o++] = cz + Math.cos(a) * off
    }
  }
  return pos
}

function gridIndex(nu, nv) {
  const idx = []
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i
      const b = a + 1
      const c = a + nu + 1
      const d = c + 1
      idx.push(a, c, b, b, c, d)
    }
  return idx
}

/** Petal geometry with a morph target for the fully-bloomed shape. */
export function petalGeometry(closed, open, depth, nu = 16, nv = 22, tint = [1, 1, 1]) {
  const g = new THREE.BufferGeometry()
  const index = gridIndex(nu, nv)
  g.setIndex(index)
  g.setAttribute('position', new THREE.BufferAttribute(petalPositions(closed, nu, nv), 3))

  const uv = new Float32Array((nu + 1) * (nv + 1) * 2)
  const col = new Float32Array((nu + 1) * (nv + 1) * 3)
  let o = 0
  let c = 0
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = i / nu
      const v = j / nv
      uv[o++] = u
      uv[o++] = v
      // baked ambient occlusion: dark deep inside the bloom and at the petal base
      const base = 0.22 + 0.78 * smooth(0.0, 0.55, v)
      const inner = 0.5 + 0.5 * depth
      const edge = 1 - 0.12 * Math.pow(Math.abs(u * 2 - 1), 4) * (1 - v)
      const s = base * inner * edge
      col[c++] = s * tint[0]
      col[c++] = s * tint[1]
      col[c++] = s * tint[2]
    }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.computeVertexNormals()

  const tmp = new THREE.BufferGeometry()
  tmp.setIndex(index)
  tmp.setAttribute('position', new THREE.BufferAttribute(petalPositions(open, nu, nv), 3))
  tmp.computeVertexNormals()
  g.morphAttributes.position = [tmp.getAttribute('position')]
  g.morphAttributes.normal = [tmp.getAttribute('normal')]
  g.morphTargetsRelative = false
  tmp.dispose()
  g.computeBoundingSphere()
  g.boundingSphere.radius *= 1.6
  return g
}

/** The arrangement: petals spiral outward on the golden angle. */
export function rosePetalSpecs(count = 30) {
  const GOLDEN = Math.PI * (3 - Math.sqrt(5))
  const specs = []
  let rng = 7
  const rand = () => ((rng = (rng * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1)
    const L = 0.44 + 0.74 * Math.pow(t, 0.7)
    const W = 0.38 + 0.9 * Math.pow(t, 0.8)
    const seed = rand()
    const base = { L, W, seed, shape: 'petal', ruffle: 0.35 + 0.9 * t, lean: 0 }
    specs.push({
      t,
      az: i * GOLDEN + (rand() - 0.5) * 0.25,
      r: 0.012 + 0.11 * Math.pow(t, 0.9),
      y: 0.03 * (1 - t),
      tiltClosed: THREE.MathUtils.degToRad(3 + 26 * Math.pow(t, 1.4)),
      tiltOpen: THREE.MathUtils.degToRad(10 + 84 * Math.pow(t, 1.15)),
      closed: { ...base, cup: 1.75 - 0.85 * t, curl: 0.12 + 0.55 * t, curlStart: 0.5, roll: 0.25 + 0.7 * t },
      open: { ...base, cup: 1.25 - 0.8 * t, curl: 0.3 + 1.35 * t, curlStart: 0.38 + 0.12 * (1 - t), roll: 0.55 + 1.25 * t },
      depth: t,
    })
  }
  return specs
}

export function sepalSpecs(count = 5) {
  const specs = []
  for (let i = 0; i < count; i++) {
    const sp = { L: 0.62, W: 0.2, cup: 0.5, curl: 1.4, curlStart: 0.2, roll: 0.2, ruffle: 0.1, seed: i * 0.37, shape: 'sepal', lean: 0 }
    specs.push({
      az: (i / count) * Math.PI * 2 + 0.3,
      r: 0.06,
      y: -0.05,
      tiltClosed: THREE.MathUtils.degToRad(80),
      tiltOpen: THREE.MathUtils.degToRad(104),
      closed: sp,
      open: { ...sp, curl: 1.8 },
      depth: 1,
    })
  }
  return specs
}

/** Tapered tube along a curve (stem / petiole). */
export function taperedTube(curve, segments, radial, r0, r1) {
  const frames = curve.computeFrenetFrames(segments, false)
  const pos = []
  const nor = []
  const uv = []
  const idx = []
  const P = new THREE.Vector3()
  for (let i = 0; i <= segments; i++) {
    const s = i / segments
    curve.getPointAt(s, P)
    const r = r0 + (r1 - r0) * s
    const N = frames.normals[i]
    const B = frames.binormals[i]
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2
      const cx = Math.cos(a)
      const cy = Math.sin(a)
      const nx = cx * N.x + cy * B.x
      const ny = cx * N.y + cy * B.y
      const nz = cx * N.z + cy * B.z
      pos.push(P.x + r * nx, P.y + r * ny, P.z + r * nz)
      nor.push(nx, ny, nz)
      uv.push(j / radial, s)
    }
  }
  for (let i = 0; i < segments; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j
      const b = a + radial + 1
      idx.push(a, b, a + 1, b, b + 1, a + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  return g
}

/** Serrated, midrib-folded rose leaf, growing along +Y. */
export function leafGeometry({ L = 0.9, W = 0.5, fold = 0.35, bend = 0.5, seed = 0 } = {}, nu = 12, nv = 20) {
  const pos = []
  const uv = []
  for (let j = 0; j <= nv; j++) {
    const v = j / nv
    const bendA = bend * v * v
    const cy = v * L * Math.cos(bendA * 0.5)
    const cz = -L * v * Math.sin(bendA * 0.5)
    const profile = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.75)), 0.85)
    const saw = 1 - 0.09 * (j % 2 === 0 ? 1 : 0) * smooth(0.08, 0.3, v) * (1 - smooth(0.85, 1, v))
    const half = (W / 2) * profile * saw
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1
      const x = u * half
      const z = cz + fold * Math.abs(x) + 0.02 * Math.sin(v * 9 + seed * 5 + u * 2)
      pos.push(x, cy, z)
      uv.push(i / nu, v)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setIndex(gridIndex(nu, nv))
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}
