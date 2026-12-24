import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { makeAvatar } from '../src/plaza/avatar'
import { colors } from '../src/plaza/model'

test('each style stands on both soles and fits the village instance batches', () => {
  const surface = new T.MeshStandardMaterial({ vertexColors: true })
  for (const plot of colors.keys()) {
    const { model, legs, arms, eyes } = makeAvatar(new T.Scene(), surface, plot)
    model.updateMatrixWorld()
    const meshes: T.Mesh[] = []
    model.traverse((obj) => {
      if (obj instanceof T.Mesh) meshes.push(obj)
    })
    // Each geometry has capacity for one instance per player of this style.
    assert.equal(new Set(meshes.map((m) => m.geometry)).size, meshes.length)
    assert.ok(meshes.length <= 15)
    assert.ok(meshes.reduce((n, m) => n + m.geometry.attributes.position.count / 3, 0) <= 3400)
    for (const [i, { thigh, shin, foot }] of legs.entries()) {
      assert.equal(Math.sign(thigh.position.x), i ? 1 : -1)
      assert.equal(Math.sign(arms[i].upper.position.x), i ? 1 : -1)
      assert.ok(Math.abs(new T.Box3().setFromObject(foot, true).min.y) < 1e-6)
      shin.rotation.x = Math.PI / 2
      assert.ok(foot.getWorldPosition(new T.Vector3()).z < -0.22)
    }
    const height = () => new T.Box3().setFromObject(eyes, true).getSize(new T.Vector3()).y
    const open = height()
    eyes.scale.y = 0.12
    assert.ok(open > 0.1 && height() < 0.02)
  }
})
