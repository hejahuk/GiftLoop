import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clear, plots, Walker, front, distance } from '../src/plaza/walk'
const seat = (plot: number) => ({ plot, id: String(plot), name: 'Guest', gift: '', wants: [] })
test('all stands can be reached from every plot without walking through a stall or water', () => {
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
