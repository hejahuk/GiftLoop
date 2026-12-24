import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MeshStandardMaterial, QuadraticBezierCurve3, Scene } from 'three'
import { makeAvatar } from '../src/plaza/avatar'
import { attach, attachment, flight, grip, reach } from '../src/plaza/carry'
import { Walker, distance } from '../src/plaza/walk'

test('a gift follows its carrier, then travels between hands and goes onto the recipient’s back', () => {
  const rig = makeAvatar(new Scene(), new MeshStandardMaterial(), 0)
  const source = attachment(),
    target = attachment()
  rig.model.position.set(3, 0.5, 2)
  rig.model.updateMatrixWorld()
  attach(source, rig, grip(-1, false))
  assert.ok(source.position.z < 2 && source.position.y > 0.8)
  reach(rig, 1)
  rig.model.updateMatrixWorld()
  attach(source, rig, grip(0, false))
  assert.ok(source.position.z > 2)
  rig.model.position.z += 2
  rig.body.rotation.y = Math.PI
  rig.model.updateMatrixWorld()
  attach(target, rig, grip(1, false))
  const curve = new QuadraticBezierCurve3()
  flight(curve, source, target)
  assert.deepEqual(curve.getPoint(0), source.position)
  assert.deepEqual(curve.getPoint(1), target.position)
  assert.ok(curve.getPoint(0.5).y > target.position.y)
  attach(target, rig, grip(1.5, false))
  assert.ok(target.position.z > 4)
  assert.equal(grip(0.5, true), 0)
})

test('approaching a player stops beside their current position', () => {
  const friend = { id: 'friend', name: 'Friend', gift: 'Book', wants: [], plot: 4 }
  const walker = new Walker({ ...friend, id: 'self', plot: 0 })
  const current = { x: -7, z: 0, heading: 0, stamp: Date.now(), seat: friend.id }
  walker.receive(current)
  walker.approach(friend)
  for (let i = 0; i < 100; i++) walker.update(0.03, 0)
  assert.ok(distance(walker.pose, current) >= 1.75 && distance(walker.pose, current) < 2.5)
})
