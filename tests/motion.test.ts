import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { makeAvatar } from '../src/plaza/avatar'
import { Motion } from '../src/plaza/motion'

const avatar = () => makeAvatar(new T.Scene(), new T.MeshStandardMaterial(), 0)

test('a planted shoe holds its world position while the other leg clears the ground', () => {
  const rig = avatar()
  const foot = new T.Vector3()
  for (const speed of [1.2, 2.4, 4, 5.5]) {
    const motion = new Motion()
    let lastZ = NaN
    let planted = 0
    let high = 0
    for (let i = 0; i < 240; i++) {
      motion.update(1 / 120, speed / 120, 0)
      if (i < 120) continue
      rig.model.position.z = (speed * i) / 120
      motion.apply(rig, i / 120, false)
      rig.legs[0].foot.getWorldPosition(foot)
      assert.ok(foot.y >= 0.07999)
      high = Math.max(high, foot.y)
      if (foot.y < 0.08001) {
        if (Number.isFinite(lastZ)) {
          assert.ok(Math.abs(foot.z - lastZ) < 0.0001)
          planted++
        }
        lastZ = foot.z
      } else lastZ = NaN
      const toe = rig.legs[0].foot.localToWorld(foot.set(0, -0.08, 0.205))
      assert.ok(toe.y >= -0.00001)
    }
    assert.ok(planted > 12)
    assert.ok(high > (speed === 5.5 ? 0.29 : 0.16))
  }
})

test('turns and strides agree across frame rates and ease to rest on the shared rig', () => {
  const rig = avatar()
  rig.body.rotation.y = 1.2
  function pose(fps: number) {
    const motion = new Motion()
    for (let i = 0; i < fps; i++) motion.update(1 / fps, 5.5 / fps, 6 / fps)
    motion.update(0, 1, 1)
    motion.apply(rig, 2.66, false)
    assert.ok(rig.chest.rotation.z < -0.12 && rig.eyes.scale.y < 0.1)
    return motion
  }
  pose(20)
  const thigh = rig.legs[0].thigh.rotation.x
  const motion = pose(60)
  assert.ok(Math.abs(thigh - rig.legs[0].thigh.rotation.x) < 1e-6)
  motion.apply(rig, 2.66, true)
  assert.equal(rig.eyes.scale.y, 1)
  assert.equal(rig.hips.position.y, 0.54)
  assert.equal(rig.body.rotation.y, 1.2)
  assert.ok(Math.abs(rig.legs[0].thigh.rotation.x) < 1e-6)
  motion.update(1 / 60, 0, 0)
  motion.apply(rig, 3, false)
  assert.ok(rig.chest.rotation.x > 0.1)
  motion.update(1, 0, 0)
  motion.apply(rig, 4, false)
  assert.ok(Math.abs(rig.legs[1].shin.rotation.x) < 1e-6)
  assert.ok(Math.abs(rig.head.rotation.y) > 0.001)
})
