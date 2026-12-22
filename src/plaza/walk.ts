import type { Stand, Step } from './model'
export type Point = { x: number; z: number }
export type Pose = Point & { heading: number }
export const plots: Point[] = [
  [-3.8, -0.8],
  [2.6, -2.8],
  [-1.7, -5.8],
  [-8.9, -3.3],
  [8.6, -5.6],
  [9.8, 1.8],
  [-9.3, 3.4],
  [1.6, 5.5],
].map(([x, z]) => ({ x, z }))
export const bridges = [-4.6, 1.65, 6.6]
export const fountain = { x: 0, z: 0 }
export const trees = [
  [-6.9, -5.1],
  [-6.2, 1.7],
  [3, -6.4],
  [7.75, -1.75],
  [-10.7, -0.25],
  [-5.95, 6.38],
  [8.6, 7.1],
]
export function standPoint(p: Stand) {
  return plots[p.plot ?? 0]
}
export function front(p: Stand): Point {
  const { x, z } = standPoint(p)
  return { x, z: z + 1.66 }
}
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export function clear(x: number, z: number) {
  if (Math.abs(x) > 11.66 || z < -7.04 || z > 8.43) return false
  if (Math.abs(x - 5.5) < 1.59 && !bridges.some((k) => Math.abs(z - k) < 0.93)) return false
  if (Math.hypot(x, z) < 1.71) return false
  if (trees.some(([u, v]) => Math.hypot(x - u, z - v) < 0.63)) return false
  return !plots.some((p) => Math.abs(x - p.x) < 1.46 && Math.abs(z - p.z) < 0.93)
}
// Breadth-first search on a small footpath grid, including diagonal corner checks.
// The closest reachable tile is used if a tap hits a rooftop or the canal.
export function pathTo(start: Point, goal: Point) {
  const cells: Point[] = [start],
    parent = [-1],
    seen = new Set(['0/0'])
  let nearest = 0
  for (let n = 0; n < cells.length; n++) {
    const p = cells[n]
    if (distance(p, goal) < distance(cells[nearest], goal)) nearest = n
    if (distance(p, goal) < 0.26) break
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++) {
        if (!u && !v) continue
        const x = p.x + u * 0.34,
          z = p.z + v * 0.34
        const key = Math.round((x - start.x) / 0.34) + '/' + Math.round((z - start.z) / 0.34)
        if (seen.has(key) || !clear(x, z) || !clear(x, p.z) || !clear(p.x, z)) continue
        seen.add(key)
        cells.push({ x, z })
        parent.push(n)
      }
  }
  const result: Point[] = []
  while (nearest > 0) {
    result.push(cells[nearest])
    nearest = parent[nearest]
  }
  return result.reverse()
}

export function spawn(p: Stand): Pose {
  const s = p.step
  return s && clear(s.x, s.z) ? { x: s.x, z: s.z, heading: s.heading } : { ...front(p), heading: 0 }
}
export class Walker {
  pose: Pose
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
    this.keys.clear()
    this.pad = { x: 0, z: 0 }
    this.path = []
  }
  go(goal: Point) {
    this.path = pathTo(this.pose, goal)
  }
  update(dt: number, yaw: number) {
    const held = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b))
    const dx = this.pad.x + held('d', 'arrowright') - held('a', 'arrowleft')
    const dz = this.pad.z + held('s', 'arrowdown') - held('w', 'arrowup')
    let x = dx * Math.cos(yaw) + dz * Math.sin(yaw),
      z = dz * Math.cos(yaw) - dx * Math.sin(yaw)
    if (Math.hypot(x, z) > 0.1) this.path = []
    else if (this.path.length) {
      const next = this.path[0]
      x = next.x - this.pose.x
      z = next.z - this.pose.z
    } else return false
    const length = Math.hypot(x, z)
    const step = Math.min(4.3 * dt, this.path.length ? length : 1)
    if (length < 0.001) {
      this.path.shift()
      return false
    }
    const { x: u, z: v } = this.pose
    const a = u + (x / length) * step,
      b = v + (z / length) * step
    if (clear(a, v)) this.pose.x = a
    if (clear(this.pose.x, b)) this.pose.z = b
    if (this.path.length && distance(this.path[0], this.pose) < 0.025) this.path.shift()
    this.pose.heading = Math.atan2(x, z)
    return u !== this.pose.x || v !== this.pose.z
  }
}
