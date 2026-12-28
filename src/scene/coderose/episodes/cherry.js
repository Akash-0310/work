// FORM//FLUX OBJECT_001: a white cherry tree, alive at night.
// A port of FORM//FLUX's episodes/cherry.py (https://github.com/Sxnjiq/formflux, MIT,
// see ../LICENSE-formflux.txt). The night sky is the site's own, so the tree's
// starfield of characters is left out; a fallen petal grows back after a while,
// so the live tree never goes bare.
import { clip, curl, layoutParts, lerp, random, smooth, tubes, v3 } from '../engine/math'
import sculptureSource from '../engine/Sculpture.jsx?raw'
import cherrySource from './cherry.js?raw'

const GOLDEN = 2.39996
const ATTACHED = 0
const FALLING = 1
const LANDED = 2
const STEP = 1 / 30 // simulation step, one video frame
const PREROLL = 7.0 // seconds of wind before the first frame
const REGROW = 90 // seconds a petal lies on the soil before its flower grows it back

// how each generation forks: children, nodes, reach, first fork, spread (radians), wander, pull towards the sky
const FORKS = [
  [9, 26, 1.0, 0.5, 1.02, 0.07, 0.3],
  [8, 16, 0.5, 0.26, 0.82, 0.085, 0.16],
  [6, 12, 0.54, 0.22, 0.8, 0.1, 0.02],
  [4, 8, 0.58, 0.25, 0.8, 0.11, -0.12],
]
// how each generation bends: hertz, damping, radians per unit of wind
const SPRINGS = [
  [0.22, 0.5, 0.012],
  [0.3, 0.26, 0.2],
  [0.48, 0.22, 0.42],
  [0.8, 0.18, 0.62],
  [1.3, 0.15, 0.85],
]
const SIDES = [44, 18, 10, 7, 5]
const CLUSTERS = 2500
const FLOWERS = 5
const PETALS = 5
const PETAL = 0.036 // length of one petal

/** An old trunk: a slow S-curve, roots and furrowed bark. */
function makeTrunk() {
  const k = 60
  const sides = SIDES[0]
  const path = new Float64Array(k * 3)
  const radius = new Float64Array(k)
  const relief = new Float64Array(k * sides)
  for (let i = 0; i < k; i++) {
    const s = i / (k - 1)
    path[i * 3] = 0.17 * Math.sin(4.4 * s) - 0.05 * s
    path[i * 3 + 1] = -0.1 + 1.55 * s
    path[i * 3 + 2] = 0.07 * Math.sin(2.6 * s + 0.6) - 0.04
    const girth = lerp(0.15, 0.08, s ** 0.8)
    radius[i] = girth
    const root = Math.exp(-s / 0.11)
    for (let j = 0; j < sides; j++) {
      const a = (2 * Math.PI * j) / (sides - 1)
      const turn = a + 0.9 * s
      const lobes = 0.55 + 0.45 * Math.sin(5 * turn) + 0.25 * Math.sin(3 * a + 1)
      let bark = 0.05 * Math.sin(7 * turn + 5 * Math.sin(6 * s))
      bark += 0.035 * Math.sin(13 * turn - 9 * s)
      relief[i * sides + j] = girth * (1 + bark + 1.55 * root * lobes)
    }
  }
  return { n: 1, k, path, radius, relief, parent: [0], node: [0] }
}

/** Unit tangent of a path stack at one node (np.gradient along the path). */
function along(level, p, i) {
  const { k, path } = level
  const a = i === 0 ? 0 : i - 1
  const b = i === k - 1 ? k - 1 : i + 1
  const o = p * k * 3
  return v3.unit([(path[o + b * 3] - path[o + a * 3]) / (b - a), (path[o + b * 3 + 1] - path[o + a * 3 + 1]) / (b - a), (path[o + b * 3 + 2] - path[o + a * 3 + 2]) / (b - a)])
}

/** Every branch of one generation puts out its children. */
function fork(rng, old, count, nodes, reach, first, spread, wander, sky) {
  const n = old.n
  const total = n * count
  const path = new Float64Array(total * nodes * 3)
  const radius = new Float64Array(total * nodes)
  const parent = new Int32Array(total)
  const node = new Int32Array(total)
  const twist = Array.from({ length: n }, () => [rng.normal(), rng.normal(), rng.normal()])
  const size = Array.from({ length: n }, (_, p) => {
    let sum = 0
    const o = p * old.k * 3
    for (let i = 1; i < old.k; i++)
      sum += Math.hypot(old.path[o + i * 3] - old.path[o + i * 3 - 3], old.path[o + i * 3 + 1] - old.path[o + i * 3 - 2], old.path[o + i * 3 + 2] - old.path[o + i * 3 - 1])
    return sum
  })
  for (let c = 0; c < total; c++) {
    const p = Math.floor(c / count)
    let s = first + ((1 - first) * (c % count)) / (count - 1)
    s = clip(s + rng.uniform(-0.05, 0.05), 0, 1)
    const at = Math.round(s * (old.k - 1))
    parent[c] = p
    node[c] = at
    // leave the parent at an angle, turning by the golden angle
    const go = along(old, p, at)
    const side = v3.unit(v3.cross(go, twist[p]))
    const other = v3.cross(go, side)
    const turn = GOLDEN * c + rng.uniform(-0.5, 0.5)
    const out = v3.add(v3.scale(side, Math.cos(turn)), v3.scale(other, Math.sin(turn)))
    const open = spread * lerp(1.15, 0.45, s) * rng.uniform(0.8, 1.2)
    const heading = v3.add(v3.scale(go, Math.cos(open)), v3.scale(out, Math.sin(open)))
    // grow: the heading wanders while the light pulls it
    let length = reach * size[p] * lerp(1.15, 0.62, s)
    length *= rng.uniform(0.75, 1.2)
    const segment = length / (nodes - 1)
    const o = (p * old.k + at) * 3
    const root = [old.path[o], old.path[o + 1], old.path[o + 2]]
    const girth = 0.66 * old.radius[p * old.k + at]
    const drift = [0, 0, 0]
    let first_ = null
    const point = [0, 0, 0]
    for (let q = 0; q < nodes; q++) {
      const k = q / (nodes - 1)
      drift[0] += rng.normal() * wander
      drift[1] += rng.normal() * wander
      drift[2] += rng.normal() * wander
      const h = v3.unit([heading[0] + drift[0], heading[1] + drift[1] + sky * k, heading[2] + drift[2]])
      if (q === 0) first_ = h
      point[0] += h[0]
      point[1] += h[1]
      point[2] += h[2]
      const w = (c * nodes + q) * 3
      path[w] = root[0] + (point[0] - first_[0]) * segment
      path[w + 1] = root[1] + (point[1] - first_[1]) * segment
      path[w + 2] = root[2] + (point[2] - first_[2]) * segment
      radius[c * nodes + q] = girth * lerp(1.0, 0.36, k)
    }
  }
  return { n: total, k: nodes, path, radius, parent, node }
}

/** Five-petal flowers in clusters along the two finest levels. */
function openFlowers(rng, levels) {
  const start = [0]
  for (const level of levels) start.push(start[start.length - 1] + level.n * level.k)
  const { n, k } = levels[4]
  const tips = Array.from({ length: n }, (_, i) => start[4] + i * k + k - 1)
  const along_ = rng.permutation(n * (k - 3)).map((p) => start[4] + Math.floor(p / (k - 3)) * k + rng.integer(2, k - 1))
  const sprigs = Array.from({ length: levels[3].n }, (_, i) => start[3] + i * 12 + 11)
  const clusters = [...tips, ...along_].slice(0, CLUSTERS - sprigs.length).concat(sprigs)
  const flowers = clusters.length * FLOWERS
  const count = flowers * PETALS
  const f = {
    node: new Int32Array(count),
    flower: new Int32Array(count),
    offset: new Float64Array(count * 3),
    across: new Float64Array(count * 3),
    along: new Float64Array(count * 3),
    flowerNode: new Int32Array(flowers),
  }
  for (let fl = 0; fl < flowers; fl++) {
    const at = clusters[Math.floor(fl / FLOWERS)]
    f.flowerNode[fl] = at
    // every flower faces out of its cluster
    const out = v3.unit([rng.normal(), rng.normal() + 0.15, rng.normal() + 0.1])
    const heart = v3.scale(out, rng.uniform(0.035, 0.085))
    const side = v3.unit(v3.cross(out, [rng.normal(), rng.normal(), rng.normal()]))
    const other = v3.cross(out, side)
    const size = PETAL * rng.uniform(0.82, 1.14)
    for (let p = 0; p < PETALS; p++) {
      const a = (2 * Math.PI * p) / PETALS
      const ray = v3.add(v3.scale(side, Math.cos(a)), v3.scale(other, Math.sin(a)))
      const cupped = v3.unit(v3.add(ray, v3.scale(out, 0.45)))
      const across = v3.cross(out, ray)
      const i = fl * PETALS + p
      f.node[i] = at
      f.flower[i] = fl
      f.offset.set(v3.add(heart, v3.scale(cupped, 0.66 * size)), i * 3)
      f.across.set(v3.scale(across, 0.36 * size), i * 3)
      f.along.set(v3.scale(cupped, 0.46 * size), i * 3)
    }
  }
  return f
}

/** Trunk, limbs, boughs, sprigs, twigs, then the blossom. */
function generateCherryTree(seed = 17) {
  const rng = random(seed)
  const levels = [makeTrunk()]
  for (const rule of FORKS) levels.push(fork(rng, levels[levels.length - 1], ...rule))
  levels.forEach((level, l) => {
    const [hertz, damping, give] = SPRINGS[l]
    const { n, k, path } = level
    level.heading = new Float64Array(n * 3)
    level.tip = new Float64Array(n * 3)
    level.across = new Float64Array(n * 3)
    level.rate = new Float64Array(n)
    for (let p = 0; p < n; p++) {
      const a = p * k * 3
      const b = (p * k + k - 1) * 3
      const head = v3.unit([path[b] - path[a], path[b + 1] - path[a + 1], path[b + 2] - path[a + 2]])
      level.heading.set(head, p * 3)
      level.tip.set([path[b], path[b + 1], path[b + 2]], p * 3)
      level.across.set(v3.unit(v3.cross(head, [0.31, 0.2, 0.93])), p * 3)
      // no two branches share the same rhythm
      level.rate[p] = 2 * Math.PI * hertz * rng.uniform(0.75, 1.3)
    }
    level.damping = damping
    level.give = give
    level.angle = new Float64Array(n * 3)
    level.speed = new Float64Array(n * 3)
    level.turn = new Float64Array(n * k * 3)
    level.moved = Float64Array.from(path)
  })
  return { levels, flowers: openFlowers(rng, levels) }
}

/** Air velocity at a point: swells, gusts and eddies. */
function simulateWind(x, y, z, t, out) {
  const swell = Math.sin(0.61 * t - 0.7 * x + 0.4 * z)
  const gust = Math.sin(1.33 * t - 1.6 * x - 0.5 * y + 1.0)
  const flurry = Math.sin(2.87 * t - 2.9 * x + 2.2 * z + 4.0)
  // gusts rise and die away as they cross the crown
  const power = 0.5 + 0.5 * Math.sin(0.52 * t - 0.6 * x - 1.9)
  let blow = 0.01 + 0.13 * swell
  blow += power * (0.1 + 0.15 * gust + 0.06 * flurry)
  const depth = 0.1 * Math.sin(0.43 * t + 0.9 * x) + 0.03 * swell
  curl(1.7 * x, 1.7 * y, 1.7 * z, 0.8 * t, out)
  out[0] = blow + 0.028 * out[0]
  out[1] = 0.12 * blow + 0.028 * out[1]
  out[2] = depth + 0.028 * out[2]
  return out
}

/** Soft uneven soil, rising a little around the roots. */
const groundHeight = (x, z) => 0.07 * Math.exp(-(x * x + z * z) / 0.45) + 0.018 * Math.sin(2.3 * x + 1) * Math.cos(2.9 * z)

/** v + turn x v, written into h at `at`. */
function bend(arr, j, tx, ty, tz, h, at) {
  const x = arr[j]
  const y = arr[j + 1]
  const z = arr[j + 2]
  h[at] = x + ty * z - tz * y
  h[at + 1] = y + tz * x - tx * z
  h[at + 2] = z + tx * y - ty * x
}

/** Rodrigues rotation of v about a unit axis. */
function spinAbout(v, axis, angle) {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const d = v3.dot(v, axis) * (1 - c)
  const x = v3.cross(axis, v)
  return [v[0] * c + x[0] * s + axis[0] * d, v[1] * c + x[1] * s + axis[1] * d, v[2] * c + x[2] * s + axis[2] * d]
}

/** The living tree: wind, swaying branches and petals that let go, fall and land. */
class Orchard {
  constructor() {
    const tree = generateCherryTree()
    this.levels = tree.levels
    this.flowers = tree.flowers
    const n = this.flowers.node.length
    const rng = random(3)
    this.rng = rng
    this.n = n
    this.clock = -PREROLL
    this.state = new Uint8Array(n)
    this.pos = new Float64Array(n * 3)
    this.vel = new Float64Array(n * 3)
    this.age = new Float64Array(n)
    this.across = Float64Array.from(this.flowers.across)
    this.along = Float64Array.from(this.flowers.along)
    this.spin = new Float64Array(n)
    this.axis = new Float64Array(n * 3)
    this.whirl = new Float64Array(n)
    this.weight = new Float64Array(n)
    this.sail = new Float64Array(n)
    this.hang = new Float64Array(n)
    this.phase = new Float64Array(n)
    this.flatAcross = new Float64Array(n * 3)
    this.flatAlong = new Float64Array(n * 3)
    this.grip = new Float64Array(n)
    this.landedAt = new Float64Array(n)
    this.cell = new Int32Array(n)
    for (let i = 0; i < n; i++) {
      this.axis.set(v3.unit([rng.normal(), rng.normal() * 0.45, rng.normal()]), i * 3)
      this.whirl[i] = rng.uniform(1.6, 4.6) * rng.sign()
      this.weight[i] = rng.uniform(0.4, 0.66)
      this.sail[i] = rng.uniform(0.7, 1.5)
      this.hang[i] = rng.uniform(0.5, 2.6) // gliding time
      this.phase[i] = rng.uniform(0, 2 * Math.PI)
      // how each petal will lie: nearly flat, any heading
      const up = v3.unit([rng.normal() * 0.3, 1, rng.normal() * 0.26 + 0.22])
      const yaw = rng.uniform(0, 2 * Math.PI)
      const side = v3.unit(v3.cross(up, [Math.cos(yaw), 0, Math.sin(yaw)]))
      const half = v3.len([this.along[i * 3], this.along[i * 3 + 1], this.along[i * 3 + 2]])
      this.flatAcross.set(v3.scale(side, half * 0.8), i * 3)
      this.flatAlong.set(v3.scale(v3.cross(side, up), half), i * 3)
      // strain a petal can take before it lets go
      this.grip[i] = rng.exponential(165)
    }
    // which level and offset each flower's node lives at, looked up once
    const flowers = this.flowers.flowerNode.length
    this.nodeLevel = new Uint8Array(flowers)
    this.nodeOffset = new Int32Array(flowers)
    for (let fl = 0; fl < flowers; fl++) {
      let i = this.flowers.flowerNode[fl]
      let l = 0
      while (i >= this.levels[l].n * this.levels[l].k) i -= this.levels[l++].n * this.levels[l - 1].k
      this.nodeLevel[fl] = l
      this.nodeOffset[fl] = i * 3
    }
    this.strain = new Float64Array(n / PETALS)
    this.carpet = new Int32Array(90 * 90)
    this.air = [0, 0, 0]
    this.held = new Float64Array(9)
  }

  /** Step the simulation up to time t; it never runs backwards. */
  advance(t) {
    let steps = 0
    // the wind before the first frame runs in full; later a slow device may skip ahead
    while (this.clock < t - 0.5 * STEP && (this.clock < 0 || steps++ < 12)) {
      this.clock += STEP
      this.animateBranches(STEP)
      this.detachPetals(STEP)
      this.updatePetals(STEP)
      this.accumulateFallenPetals(this.detectGroundCollision())
      this.regrow()
    }
    if (this.clock < t - 0.5 * STEP) this.clock = t // too far behind: skip ahead
  }

  /** Damped springs: finer branches give more. */
  animateBranches(dt) {
    let prev = null
    for (const level of this.levels) {
      const { n, k, path, heading, tip, rate, angle, speed, turn, moved } = level
      for (let p = 0; p < n; p++) {
        const air = simulateWind(tip[p * 3], tip[p * 3 + 1], tip[p * 3 + 2], this.clock, this.air)
        const h = [heading[p * 3], heading[p * 3 + 1], heading[p * 3 + 2]]
        const push = v3.cross(h, air)
        const drag = 2 * level.damping * rate[p]
        for (let c = 0; c < 3; c++) {
          const pull = rate[p] * rate[p] * (level.give * push[c] - angle[p * 3 + c]) - drag * speed[p * 3 + c]
          speed[p * 3 + c] += pull * dt
          angle[p * 3 + c] += speed[p * 3 + c] * dt
        }
        // carried by the parent, then bending by itself
        let rx = 0
        let ry = 0
        let rz = 0
        let bx = 0
        let by = 0
        let bz = 0
        if (prev) {
          const at = (level.parent[p] * prev.k + level.node[p]) * 3
          rx = prev.turn[at]
          ry = prev.turn[at + 1]
          rz = prev.turn[at + 2]
          bx = prev.moved[at] - prev.path[at]
          by = prev.moved[at + 1] - prev.path[at + 1]
          bz = prev.moved[at + 2] - prev.path[at + 2]
        }
        let sx = bx
        let sy = by
        let sz = bz
        for (let i = 0; i < k; i++) {
          const o = (p * k + i) * 3
          const s = (i / (k - 1)) ** 1.4
          const tx = rx + angle[p * 3] * s
          const ty = ry + angle[p * 3 + 1] * s
          const tz = rz + angle[p * 3 + 2] * s
          turn[o] = tx
          turn[o + 1] = ty
          turn[o + 2] = tz
          if (i > 0) {
            const ex = path[o] - path[o - 3]
            const ey = path[o + 1] - path[o - 2]
            const ez = path[o + 2] - path[o - 1]
            sx += ty * ez - tz * ey
            sy += tz * ex - tx * ez
            sz += tx * ey - ty * ex
          }
          moved[o] = path[o] + sx
          moved[o + 1] = path[o + 1] + sy
          moved[o + 2] = path[o + 2] + sz
        }
      }
      prev = level
    }
  }

  /** Where petal i sits while its flower holds it: position, across, along (into this.held). */
  hold(i) {
    const f = this.flowers
    const home = f.flower[i]
    const flutter = 0.1 * Math.sin(5.1 * this.clock * this.sail[home] + this.phase[home])
    const level = this.levels[this.nodeLevel[home]]
    const o = this.nodeOffset[home]
    const tx = level.turn[o] * 1.5 + flutter * 0.6
    const ty = level.turn[o + 1] * 1.5
    const tz = level.turn[o + 2] * 1.5 + flutter
    const h = this.held
    const j = i * 3
    // v + turn x v, for the offset, the across and the along half axes
    bend(f.offset, j, tx, ty, tz, h, 0)
    bend(f.across, j, tx, ty, tz, h, 3)
    bend(f.along, j, tx, ty, tz, h, 6)
    h[0] += level.moved[o]
    h[1] += level.moved[o + 1]
    h[2] += level.moved[o + 2]
    return h
  }

  /** Wind wears each flower until some petals let go. */
  detachPetals(dt) {
    const f = this.flowers
    for (let fl = 0; fl < this.strain.length; fl++) {
      const moved = this.levels[this.nodeLevel[fl]].moved
      const o = this.nodeOffset[fl]
      const air = simulateWind(moved[o], moved[o + 1], moved[o + 2], this.clock, this.air)
      this.strain[fl] += (v3.len(air) / 0.2) ** 2 * dt
      for (let p = 0; p < PETALS; p++) {
        const i = fl * PETALS + p
        if (this.state[i] !== ATTACHED || this.strain[fl] <= this.grip[i]) continue
        const h = this.hold(i)
        this.pos.set(h.subarray(0, 3), i * 3)
        this.across.set(h.subarray(3, 6), i * 3)
        this.along.set(h.subarray(6, 9), i * 3)
        const w = simulateWind(h[0], h[1], h[2], this.clock, this.air)
        this.vel.set([0.5 * w[0], 0.5 * w[1], 0.5 * w[2]], i * 3)
        this.state[i] = FALLING
        this.age[i] = 0
      }
    }
  }

  /** Gravity, drag, wind and tumbling, petal by petal. */
  updatePetals(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] !== FALLING) continue
      const age = (this.age[i] += dt)
      const phase = this.phase[i]
      this.spin[i] += this.whirl[i] * smooth(0, 1.2, age) * dt
      // a petal lying flat on the air sinks more slowly
      const flat = 1 - 0.45 * Math.cos(this.spin[i]) ** 2
      const fall = this.weight[i] * flat * smooth(-0.2, this.hang[i], age)
      const o = i * 3
      const w = simulateWind(this.pos[o], this.pos[o + 1], this.pos[o + 2], this.clock, this.air)
      const aim = [w[0] * this.sail[i] + 0.13 * Math.sin(1.9 * age + phase), w[1] * this.sail[i] - fall, w[2] * this.sail[i] + 0.11 * Math.cos(1.5 * age + phase) - Math.max(this.pos[o + 2] - 0.95, 0)]
      const k = Math.min(dt / 0.28, 1)
      for (let c = 0; c < 3; c++) {
        this.vel[o + c] += (aim[c] - this.vel[o + c]) * k
        this.pos[o + c] += this.vel[o + c] * dt
      }
    }
  }

  /** Soil plus the petals already lying there, under petal i. */
  floor(i) {
    const x = this.pos[i * 3]
    const z = this.pos[i * 3 + 2]
    const cx = clip(Math.floor(x * 15 + 45), 0, 89)
    const cz = clip(Math.floor(z * 15 + 45), 0, 89)
    const pile = Math.min(this.carpet[cx * 90 + cz], 12)
    return [groundHeight(x, z) + 0.014 + 0.003 * pile, cx * 90 + cz]
  }

  /** Which petals reached the soil during this step? */
  detectGroundCollision() {
    const hit = []
    const trunk = this.levels[0].moved
    const k = this.levels[0].k
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] !== FALLING) continue
      const o = i * 3
      const y = this.pos[o + 1]
      // slide around the trunk and its roots
      let j = 0
      while (j < k - 2 && trunk[(j + 1) * 3 + 1] < y) j++
      const f = clip((y - trunk[j * 3 + 1]) / (trunk[(j + 1) * 3 + 1] - trunk[j * 3 + 1]), 0, 1)
      const x = this.pos[o] - lerp(trunk[j * 3], trunk[(j + 1) * 3], f)
      const z = this.pos[o + 2] - lerp(trunk[j * 3 + 2], trunk[(j + 1) * 3 + 2], f)
      if (y < 1.2) {
        const bark = 0.15 + 0.23 * Math.exp(-Math.max(y, 0) / 0.13)
        const away = Math.max(Math.hypot(x, z), 1e-4)
        const push = clip(bark - away, 0, 0.018) / away
        this.pos[o] += x * push
        this.pos[o + 2] += z * push
      }
      if (this.pos[o + 1] <= this.floor(i)[0]) hit.push(i)
    }
    return hit
  }

  /** A landed petal stays exactly where it fell (until its flower grows it back). */
  accumulateFallenPetals(hit) {
    for (const i of hit) {
      const [height, cell] = this.floor(i)
      this.pos[i * 3 + 1] = height
      this.vel.fill(0, i * 3, i * 3 + 3)
      this.across.set(this.flatAcross.subarray(i * 3, i * 3 + 3), i * 3)
      this.along.set(this.flatAlong.subarray(i * 3, i * 3 + 3), i * 3)
      this.state[i] = LANDED
      this.landedAt[i] = this.clock
      this.cell[i] = cell
      this.carpet[cell]++
    }
  }

  /** The live tree only: long-fallen petals bloom again on their flower. */
  regrow() {
    if (Math.round(this.clock / STEP) % 30) return
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] !== LANDED || this.clock - this.landedAt[i] < REGROW) continue
      this.state[i] = ATTACHED
      this.carpet[this.cell[i]]--
      this.spin[i] = 0
      this.age[i] = 0
      this.grip[i] = this.strain[this.flowers.flower[i]] + this.rng.exponential(165)
    }
  }

  /** Every petal as a tiny 2 x 2 sheet, in any state; w = how free it is. */
  petalsNow(out, base) {
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] === ATTACHED) {
        const h = this.hold(i)
        let w = (base + i * 4) * 4
        for (let su = -1; su <= 1; su += 2)
          for (let sv = -1; sv <= 1; sv += 2) {
            out[w] = h[0] + su * h[3] + sv * h[6]
            out[w + 1] = h[1] + su * h[4] + sv * h[7]
            out[w + 2] = h[2] + su * h[5] + sv * h[8]
            out[w + 3] = 0
            w += 4
          }
        continue
      }
      let pos
      let across
      let along
      const o = i * 3
      {
        pos = [this.pos[o], this.pos[o + 1], this.pos[o + 2]]
        across = [this.across[o], this.across[o + 1], this.across[o + 2]]
        along = [this.along[o], this.along[o + 1], this.along[o + 2]]
        if (this.state[i] === FALLING) {
          const axis = [this.axis[o], this.axis[o + 1], this.axis[o + 2]]
          // settle flat over the last few centimetres
          const k = smooth(0.16, 0.0, pos[1] - this.floor(i)[0])
          const settle = (half, flat) => {
            const v = spinAbout(half, axis, this.spin[i])
            const size = v3.len(v)
            return v3.scale(v3.unit(v3.lerp(v, flat, k)), size)
          }
          across = settle(across, [this.flatAcross[o], this.flatAcross[o + 1], this.flatAcross[o + 2]])
          along = settle(along, [this.flatAlong[o], this.flatAlong[o + 1], this.flatAlong[o + 2]])
        }
      }
      const free = smooth(0, 0.6, this.age[i])
      let w = (base + i * 4) * 4
      for (const su of [-1, 1])
        for (const sv of [-1, 1]) {
          out[w] = pos[0] + su * across[0] + sv * along[0]
          out[w + 1] = pos[1] + su * across[1] + sv * along[1]
          out[w + 2] = pos[2] + su * across[2] + sv * along[2]
          out[w + 3] = free
          w += 4
        }
    }
  }
}

/** Rings of dim text around the trunk. */
function makeSoil(out, base) {
  let o = base * 4
  for (let i = 0; i < 180; i++) {
    const a = (2 * Math.PI * i) / 179
    for (let j = 0; j < 60; j++) {
      const reach = 0.08 + (0.92 * j) / 59
      const x = 2.5 * reach * Math.sin(a)
      const z = 2.1 * reach * Math.cos(a)
      out[o] = x
      out[o + 1] = groundHeight(x, z)
      out[o + 2] = z
      o += 4
    }
  }
}

/** Everything the engine needs to bring the cherry tree to life. */
export default function build() {
  const orchard = new Orchard()
  const names = ['trunk', 'limbs', 'boughs', 'sprigs', 'twigs']
  const glyphs = [0.034, 0.029, 0.023, 0.018, 0.015]
  const densities = [1.15, 1.1, 1, 1, 1]
  const parts = orchard.levels.map((level, l) => ({ name: names[l], material: 'bark', n: level.n, nu: level.k, nv: SIDES[l], glyph: glyphs[l], density: densities[l], thin: true }))
  parts.push({ name: 'blossom', material: 'petal', n: orchard.n, nu: 2, nv: 2, single: true })
  parts.push({ name: 'soil', material: 'soil', n: 1, nu: 180, nv: 60, glyph: 0.04, density: 0.75, lift: 0.65 })
  const vertices = layoutParts(parts)
  const palette = {
    bark: [[0.13, 0.11, 0.21], [0.66, 0.65, 0.76], [1.0, 0.99, 1.0]],
    petal: [[0.25, 0.22, 0.38], [0.8, 0.79, 0.9], [1.0, 0.98, 0.94]],
    soil: [[0.03, 0.03, 0.05], [0.16, 0.15, 0.22], [0.3, 0.29, 0.38]],
  }

  function pose(out, t) {
    orchard.advance(t)
    orchard.levels.forEach((level, l) => {
      const girth = level.relief ? (p, i, j) => level.relief[i * SIDES[0] + j] : (p, i) => level.radius[p * level.k + i]
      tubes(out, parts[l].offset, level.moved, level.k, SIDES[l], girth, level.across)
    })
    orchard.petalsNow(out, parts[5].offset)
    makeSoil(out, parts[6].offset)
    return out
  }

  function tones(rest) {
    const out = new Float32Array(vertices)
    const rng = random(5)
    for (let l = 0; l < 5; l++) for (let i = parts[l].offset; i < parts[l].offset + parts[l].count; i++) out[i] = 0.35 + 0.3 * smooth(0.2, 2.5, rest[i * 4 + 1])
    // ivory in front and on top, silver-violet deep in the crown
    const b = parts[5]
    for (let p = 0; p < b.n; p++) {
      const jitter = rng.uniform(-0.16, 0.16)
      for (let q = 0; q < 4; q++) {
        const i = b.offset + p * 4 + q
        out[i] = clip(0.5 + 0.28 * rest[i * 4 + 2] + 0.14 * (rest[i * 4 + 1] - 1.9) + jitter, 0, 1)
      }
    }
    const s = parts[6]
    for (let i = s.offset; i < s.offset + s.count; i++) {
      const far = Math.hypot(rest[i * 4] / 2.3, (rest[i * 4 + 2] - 0.1) / 1.9)
      out[i] = 0.4 - 1.4 * smooth(0.25, 1.0, far)
    }
    return out
  }

  return {
    parts,
    vertices,
    palette: () => parts.map((p) => palette[p.material]),
    lights: { key: [-0.5, 0.95, 0.62], keyGain: 0.95, ambient: 0.4, rim: 0.45, through: 0.6, span: 2.7 },
    lightTarget: [0, 1.6, 0],
    fill: 0.05,
    formed: true,
    duration: 20,
    restTime: 0,
    drift: { share: 0 },
    cues: [
      [-0.8, cherrySource, 'generateCherryTree'],
      [3.1, cherrySource, 'simulateWind'],
      [5.7, cherrySource, 'animateBranches'],
      [8.2, cherrySource, 'detachPetals'],
      [10.4, cherrySource, 'updatePetals'],
      [12.9, cherrySource, 'detectGroundCollision'],
      [14.8, cherrySource, 'accumulateFallenPetals'],
      [16.7, cherrySource, 'petalsNow'],
      [18.5, sculptureSource, 'renderFrame'],
    ],
    pose,
    births: () => new Float32Array(vertices).fill(-60), // everything exists long before the first frame
    tones,
    poseHz: 30, // the wind is simulated at 30 steps a second
    // a white tree standing on the moonlit ground, turning a few degrees each way
    place: { scale: 1.45, ground: 0, tilt: 0, sway: 0.25, head: 2.0, hit: 1.6 },
  }
}
