import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MeshStandardMaterial, Scene } from 'three'
import {
  boulevard,
  bridges,
  bridgeHeight,
  clear,
  plots,
  Walker,
  front,
  distance,
} from '../src/plaza/walk'
import { wildlife } from '../src/plaza/wildlife'
const seat = (plot: number) => ({ plot, id: String(plot), name: 'Guest', gift: '', wants: [] })
test('manual movement accelerates, coasts to rest and brakes consistently across frame rates', () => {
  function walk(fps: number) {
    const w = new Walker(seat(0))
    w.pose = { x: 0, z: boulevard.z, heading: 0 }
    w.keys.add('d')
    w.update(1 / fps, 0)
    assert.ok(w.pose.x > 0 && w.pose.x < 5.5 / fps)
    for (let i = 1; i < fps; i++) w.update(1 / fps, 0)
    const released = w.pose.x
    w.keys.clear()
    for (let i = 0; i < fps; i++) w.update(1 / fps, 0)
    assert.ok(w.pose.x > released && w.pose.x - released < 0.5)
    assert.equal(w.update(1 / fps, 0), false)
    return w.pose.x
  }
  assert.ok(Math.abs(walk(20) - walk(120)) < 0.01)
})

test('Shift walks, half stick walks and full stick runs without a diagonal speed boost', () => {
  for (const fps of [20, 60, 144]) {
    const w = new Walker(seat(0))
    w.pose = { x: -15, z: boulevard.z, heading: 0 }
    function speed() {
      for (let i = 0; i < fps / 2; i++) w.update(1 / fps, 0)
      const from = { ...w.pose }
      for (let i = 0; i < fps / 2; i++) w.update(1 / fps, 0)
      return distance(from, w.pose) * 2
    }
    w.keys.add('shift').add('d').add('s')
    assert.ok(Math.abs(speed() - 2.4) < 0.01)
    w.keys.clear()
    w.pad.x = 0.5
    assert.ok(Math.abs(speed() - 2.4) < 0.1)
    w.pad.x = 1
    assert.ok(Math.abs(speed() - 5.5) < 0.01)
    w.pad.x = 0.05
    assert.equal(speed(), 0)
  }
})

test('tap travel carries speed through waypoints, manual takeover and a second tap', () => {
  for (const fps of [20, 60, 144]) {
    const w = new Walker(seat(0))
    w.pose = { x: 0, z: boulevard.z, heading: 0 }
    const goal = { x: 20, z: boulevard.z }
    w.go(goal)
    for (let i = 0; i < 2 * fps; i++) w.update(1 / fps, 0)
    assert.ok(Math.abs(w.pose.x - 10.37) < 0.02)
    w.keys.add('d')
    for (let i = 0; i < fps / 2; i++) w.update(1 / fps, 0)
    assert.ok(Math.abs(w.pose.x - 13.12) < 0.02)
    w.keys.clear()
    w.go(goal)
    for (let i = 0; i < fps / 2; i++) w.update(1 / fps, 0)
    assert.ok(Math.abs(w.pose.x - 15.87) < 0.02)
    w.keys.add('a')
    w.update(1 / fps, 0)
    assert.ok(w.pose.x > 15.87)
    for (let i = 1; i < fps / 2; i++) w.update(1 / fps, 0)
    assert.ok(w.pose.x < 15 && w.pose.heading < 0)
  }
})

test('facing into the fountain from a rotated view comes to a complete stop', () => {
  const w = new Walker(seat(0))
  w.pose = { x: 3, z: 0, heading: 0 }
  w.keys.add('w')
  for (let i = 0; i < 60; i++) w.update(1 / 60, Math.PI / 2)
  assert.equal(w.update(1 / 60, Math.PI / 2), false)
  assert.ok(Math.abs(w.pose.heading + Math.PI / 2) < 0.001)
  assert.ok(w.pose.x >= 1.71 && w.pose.x < 1.72)
})

test('tap movement builds speed and stops at the requested position', () => {
  const w = new Walker(seat(0))
  w.pose = { x: 0, z: boulevard.z, heading: 0 }
  w.go({ x: 2, z: boulevard.z })
  w.update(0.05, 0)
  assert.ok(w.pose.x > 0 && w.pose.x < 0.1)
  for (let i = 0; i < 30; i++) w.update(0.05, 0)
  assert.equal(w.pose.x, 2)
  assert.equal(w.update(0.05, 0), false)
})

test('round obstacles leave corners free and stop a walker at the trunk', () => {
  assert.ok(clear(-6.2 + 0.48, 1.7 + 0.48))
  const w = new Walker(seat(0))
  w.pose = { x: -6.2, z: 3.2, heading: 0 }
  w.keys.add('w')
  for (let i = 0; i < 45; i++) w.update(0.05, 0)
  assert.ok(w.pose.z >= 2.25 && w.pose.z < 2.35)
  w.stop()
  assert.equal(w.update(0.05, 0), false)
})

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
  for (const z of bridges) {
    assert.equal(bridgeHeight(5.5, z), 0.156)
    assert.ok(bridgeHeight(4, z) > 0 && bridgeHeight(4, z) < bridgeHeight(5.5, z))
    assert.equal(bridgeHeight(3.7, z + 1.4), 0)
  }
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
