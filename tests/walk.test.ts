import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MeshStandardMaterial, Scene } from 'three'
import { boulevard, bridges, clear, plots, Walker, front, distance } from '../src/plaza/walk'
import { wildlife } from '../src/plaza/wildlife'
const seat = (plot: number) => ({ plot, id: String(plot), name: 'Guest', gift: '', wants: [] })
test('all stands can be reached from every plot without walking through a stall or water', () => {
  assert.equal(plots.length, 100)
  assert.equal(new Set(plots.map(({ x, z }) => [x, z].join())).size, 100)
  for (const index of plots.keys())
    for (const end of plots.keys()) {
      const walker = new Walker(seat(index)),
        goal = front(seat(end))
      assert.ok(clear(walker.pose.x, walker.pose.z))
      walker.go(goal)
      for (let frame = 0; frame < 1000 && walker.path.length; frame++) {
        walker.update(0.045, 0)
        assert.ok(clear(walker.pose.x, walker.pose.z))
      }
      assert.ok(distance(walker.pose, goal) < 0.32, index + ' to ' + end)
    }
})
test('the perimeter boulevard is a full loop and the canal can only be crossed at bridges', () => {
  for (const side of [-1, 1]) {
    for (let x = -boulevard.x; x <= boulevard.x; x += 0.25) assert.ok(clear(x, side * boulevard.z))
    for (let z = -boulevard.z; z <= boulevard.z; z += 0.25) assert.ok(clear(side * boulevard.x, z))
  }
  for (let z = -boulevard.z; z <= boulevard.z; z += 0.25)
    assert.equal(
      clear(5.5, z),
      bridges.some((b) => Math.abs(b - z) < 0.93),
    )
})
test('wildlife moves on the ground, in the canal and above town, and freezes for reduced motion', () => {
  const scene = new Scene()
  const tick = wildlife(scene, new MeshStandardMaterial(), true)
  const positions = (time: number) => {
    tick(time)
    return scene.children.map((model) => model.position.clone())
  }
  const start = positions(0)
  const moved = positions(0.45).filter((p, i) => p.distanceTo(start[i]) > 0.05)
  assert.ok(moved.some(({ y }) => y >= 0 && y < 1))
  assert.ok(moved.some(({ y }) => y > 2))
  const ducks = moved.filter(({ y }) => y < 0)
  assert.ok(ducks.length > 0 && ducks.every(({ x, z }) => Math.abs(x - 5.5) < 1 && !clear(x, z)))
  assert.deepEqual(positions(0), start)
})
test('manual steering cancels auto-walk, respects view direction and rejects stale positions', () => {
  const w = new Walker(seat(0))
  w.go(front(seat(1)))
  w.keys.add('w')
  const old = w.pose.x
  w.update(0.05, Math.PI / 2)
  assert.ok(w.pose.x < old)
  assert.equal(w.path.length, 0)
  const s = { ...w.pose, stamp: 100, seat: 'Sam' }
  w.receive(s)
  w.receive({ ...s, stamp: 5 })
  w.receive({ ...s, x: 1000, stamp: 200 })
  assert.deepEqual(w.others.get('Sam'), s)
})

import { direction } from '../src/plaza/screenMap'
test('screen angles rotate outgoing and incoming paths with fallback for overlap', () => {
  const a = { x: 0, y: 0, angle: 0 },
    b = { x: 1, y: 0, angle: Math.PI / 2 }
  assert.deepEqual(direction(a, b), { x: '120vmax', y: '0vmax' })
  assert.deepEqual(direction(b, a), { x: '0vmax', y: '120vmax' })
  assert.equal(direction(a, a), undefined)
  assert.equal(direction(a, undefined), undefined)
})
