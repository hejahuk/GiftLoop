import type { Stand, Step } from './model'
export type Point = { x: number; z: number }
export type Pose = Point & { heading: number }
export const bounds = { x: 36, z: 32 }
export const boulevard = { x: 33.5, z: 29.5 }
export const plots: Point[] = [
  [-3.55, -0.8],
  [-2, -6.42],
  [2.6, -2.8],
  [-8.9, -3.3],
  [8.6, -5.6],
  [9.8, 1.8],
  [-9.3, 3.4],
  [1.6, 5.5],
].map(([x, z]) => ({ x, z }))
export const bridges = [-boulevard.z, -19, -12, -4.6, 1.65, 6.6, 10, 21, boulevard.z]
export function bridgeHeight(x: number, z: number) {
  const y = 0.156 - 0.13 * ((x - 5.5) / (6 * 0.313)) ** 2
  return y > 0 && bridges.some((center) => Math.abs(z - center) <= 1.2) ? y : 0
}
export const fountain = { x: 0, z: 0 }
export const lamps = [
  [-5.94, -3.96],
  [3.74, -5.85],
  [-10.95, 6.54],
  [7.39, 5.1],
  [-4.95, 3.22],
  [3.73, 3.03],
]
export const trees = [
  [-6.9, -5.1],
  [-6.2, 1.7],
  [3, -6.4],
  [7.75, -1.75],
  [-10.7, -0.25],
  [-5.95, 6.38],
  [8.6, 7.1],
]
export const houses = [
  [-8.6, -9.5],
  [-4.3, -9.5],
  [0, -9.5],
  [9.1, -9.5],
  [9, 12.1],
]
export const districts = [
  [-22, 0],
  [22, 0],
  [-4, -20],
  [-4, 20],
  [-22, -20],
  [22, -20],
  [-22, 20],
  [22, 20],
]
// The two canal neighborhoods have narrower blocks. Start near the fountain.
for (const [i, [cx, cz]] of districts.entries()) {
  const quay = cx === -4
  for (let row = 0; row < 3; row++) {
    const z = cz + 6 * row - 7
    for (let col = 0; col < (quay ? 4 : 5); col++) {
      const x = cx + 4 * col - (quay ? 6 : 8)
      if (quay ? row === 1 && (col === 1 || col === 2) : col === (i + 2 * row) % 5) houses.push([x, z])
      else plots.push({ x, z })
    }
    for (const side of [-1, 1]) trees.push([cx + side * (row === 1 ? 3 : 5), z + 3.65])
  }
}
export function standPoint(p: Stand) {
  return plots[p.plot ?? 0]
}
export function front(p: Stand): Point {
  const { x, z } = standPoint(p)
  return { x, z: z + 1.66 }
}
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
// Bucket footprints once so every movement update checks just its own block.
const columns = bounds.x / 2 + 1
type Obstacle = [x: number, z: number, halfWidthOrRadius: number, halfDepth?: number]
const blocks: Obstacle[][] = Array.from({ length: columns * (bounds.z / 2 + 1) }, () => [])
function block(x: number, z: number) {
  return blocks[Math.floor((x + bounds.x) / 4) + columns * Math.floor((z + bounds.z) / 4)]
}
function obstacle(x: number, z: number, w: number, d?: number) {
  const depth = d ?? w
  for (let u = Math.floor((x - w) / 4); u <= Math.floor((x + w) / 4); u++)
    for (let v = Math.floor((z - depth) / 4); v <= Math.floor((z + depth) / 4); v++)
      block(u * 4, v * 4).push([x, z, w, d])
}
for (const { x, z } of plots) obstacle(x, z, 1.46, 0.93)
for (const [x, z] of houses) obstacle(x, z, 1.99, 1.95)
for (const [x, z] of trees) obstacle(x, z, 0.55)
for (const [x, z] of lamps) obstacle(x, z, 0.32)
export function clear(x: number, z: number) {
  if (!(Math.abs(x) <= bounds.x && Math.abs(z) <= bounds.z)) return false
  if (Math.abs(x - 5.5) < 1.59 && !bridges.some((k) => Math.abs(z - k) < 0.93)) return false
  if (x * x + z * z < 1.71 ** 2) return false
  for (const [u, v, w, d] of block(x, z)) {
    if (
      d === undefined ? (x - u) ** 2 + (z - v) ** 2 < w * w : Math.abs(x - u) < w && Math.abs(z - v) < d
    )
      return false
  }
  return true
}
const width = bounds.x * 4 + 1,
  count = width * (bounds.z * 4 + 1)
function cell(i: number) {
  return { x: (i % width) / 2 - bounds.x, z: Math.floor(i / width) / 2 - bounds.z }
}
function closest(p: Point) {
  const clamp = (v: number, r: number) => Math.round(2 * (Math.min(r, Math.max(-r, v)) + r))
  return clamp(p.x, bounds.x) + width * clamp(p.z, bounds.z)
}
let open: Uint8Array | undefined
const parent = new Int32Array(count),
  queue = new Uint16Array(count)
const offsets = [1, -1, width, -width, width + 1, width - 1, -width + 1, -width - 1]
// Search the half-unit grid, retaining the tree for repeated taps from the same cell.
export function pathTo(start: Point, goal: Point) {
  if (!clear(start.x, start.z) || !Number.isFinite(goal.x) || !Number.isFinite(goal.z)) return []
  if (!open) {
    open = new Uint8Array(count)
    for (let i = 0; i < count; i++) {
      const { x, z } = cell(i)
      open[i] = Number(clear(x, z))
    }
    parent.fill(-1)
  }
  let first = closest(start),
    nearest = closest(goal)
  if (!open[first]) {
    const valid = offsets
      .map((d) => first + d)
      .filter((n) => open![n] && distance(start, cell(n)) < 0.85)
    if (!valid.length) return []
    first = valid.sort((a, b) => distance(start, cell(a)) - distance(start, cell(b)))[0]
  }
  if (parent[first] !== first) {
    parent.fill(-1)
    parent[first] = first
    queue[0] = first
    let tail = 1
    for (let i = 0; i < tail; i++) {
      const here = queue[i]
      for (const d of offsets) {
        const next = here + d
        if (!open[next] || parent[next] !== -1) continue
        const dx = (next % width) - (here % width)
        if (Math.abs(dx) > 1 || !open[here + dx] || !open[next - dx]) continue
        parent[next] = here
        queue[tail++] = next
      }
    }
  }
  if (parent[nearest] === -1) {
    let best = Infinity
    for (let i = 0; i < count; i++) {
      if (parent[i] === -1) continue
      const p = cell(i),
        d = (p.x - goal.x) ** 2 + (p.z - goal.z) ** 2
      if (d < best) {
        nearest = i
        best = d
      }
    }
  }
  const result: Point[] = []
  if (clear(goal.x, goal.z) && distance(cell(nearest), goal) < 0.4) result.push(goal)
  while (nearest !== first) {
    result.push(cell(nearest))
    nearest = parent[nearest]
  }
  if (distance(start, cell(first)) > 0.001) result.push(cell(first))
  return result.reverse()
}

export function spawn(p: Stand): Pose {
  const s = p.step
  return s && clear(s.x, s.z) ? { x: s.x, z: s.z, heading: s.heading } : { ...front(p), heading: 0 }
}
const maxSpeed = 5.5,
  acceleration = 24,
  braking = 38
export class Walker {
  pose: Pose
  private vx = 0
  private vz = 0
  private pace = 0
  keys = new Set<string>()
  pad: Point = { x: 0, z: 0 }
  path: Point[] = []
  others = new Map<string, Step>()
  constructor(self: Stand) {
    this.pose = spawn(self)
  }
  receive(s: Step) {
    if (s.stamp > (this.others.get(s.seat)?.stamp ?? 0) && clear(s.x, s.z)) this.others.set(s.seat, s)
  }
  stop() {
    this.vx = this.vz = 0
    this.keys.clear()
    this.pad = { x: 0, z: 0 }
    this.path = []
  }
  go(goal: Point) {
    this.pace = 0
    this.vx = this.vz = 0
    this.path = pathTo(this.pose, goal)
  }
  update(dt: number, yaw: number) {
    if (!(dt > 0)) return false
    const held = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b))
    const dx = this.pad.x + held('d', 'arrowright') - held('a', 'arrowleft')
    const dz = this.pad.z + held('s', 'arrowdown') - held('w', 'arrowup')
    let x = dx * Math.cos(yaw) + dz * Math.sin(yaw),
      z = dz * Math.cos(yaw) - dx * Math.sin(yaw)
    const input = Math.hypot(x, z)
    if (input > 0.1) this.path = []
    const { x: u, z: v } = this.pose
    if (this.path.length) {
      const next = this.path[0]
      const length = distance(next, this.pose)
      const remaining = length + (this.path[1] ? distance(next, this.path[1]) : 0)
      const speed = Math.min(
        maxSpeed,
        this.pace + acceleration * dt,
        Math.sqrt(2 * braking * remaining),
      )
      const fraction = length ? Math.min(1, ((this.pace + speed) * dt) / (2 * length)) : 0
      this.pace = speed
      x = (next.x - u) * fraction
      z = (next.z - v) * fraction
      if (clear(u + x, v)) this.pose.x += x
      if (clear(this.pose.x, v + z)) this.pose.z += z
      if (distance(next, this.pose) < 0.001) this.path.shift()
    } else {
      const moving = input > 0.1
      if (!moving && !this.vx && !this.vz) return false
      const speed = moving ? maxSpeed / Math.max(1, input) : 0
      const targetX = x * speed,
        targetZ = z * speed
      // Short substeps keep collision and stopping distances consistent on slower displays.
      const steps = Math.ceil(Math.min(dt, 0.1) * 120)
      const h = Math.min(dt, 0.1) / steps
      for (let i = 0; i < steps; i++) {
        const dx = targetX - this.vx,
          dz = targetZ - this.vz
        const change = Math.hypot(dx, dz)
        const amount = (moving ? acceleration : braking) * h
        const vx = change <= amount ? targetX : this.vx + (dx * amount) / change
        const vz = change <= amount ? targetZ : this.vz + (dz * amount) / change
        const a = this.pose.x + ((this.vx + vx) * h) / 2,
          b = this.pose.z + ((this.vz + vz) * h) / 2
        if (clear(a, this.pose.z)) {
          this.pose.x = a
          this.vx = vx
        } else this.vx = 0
        if (clear(this.pose.x, b)) {
          this.pose.z = b
          this.vz = vz
        } else this.vz = 0
      }
      x = this.pose.x - u
      z = this.pose.z - v
    }
    if (x || z) this.pose.heading = Math.atan2(x, z)
    return u !== this.pose.x || v !== this.pose.z
  }
}
