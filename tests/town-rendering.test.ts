import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { daylight } from '../src/plaza/daylight'
import { buildTown, stall } from '../src/plaza/town'
import { growTree } from '../src/plaza/trees'
import { kit } from '../src/plaza/kit'

test('seasonal trees stay rooted and batch into a single mesh within each detail budget', () => {
  const surface = new T.MeshStandardMaterial()
  for (const low of [true, false]) {
    for (const key of [0, 1, 2, 3, 4, 5]) {
      const tree = new T.Group()
      growTree(tree, surface, key === 0 ? 'winter' : 'plaza', low, key)
      kit(surface, true).bake(tree)
      assert.equal(tree.children.length, 1)
      const geometry = (tree.children[0] as T.Mesh).geometry
      geometry.computeBoundingBox()
      const bounds = geometry.boundingBox!
      assert.ok(bounds.min.y <= 0 && bounds.max.y > 3 && bounds.max.y < 4)
      assert.ok(geometry.attributes.position.count / 3 <= (low ? 330 : 1200))
      assert.ok(geometry.attributes.normal.array.every(Number.isFinite))
    }
  }
})

function checkTextureScale({ attributes: { position, uv } }: T.BufferGeometry, cloth: boolean) {
  const point = (i: number) => new T.Vector3().fromBufferAttribute(position, i)
  const texel = (i: number) => new T.Vector2(uv.getX(i), uv.getY(i))
  for (let i = 0; i < position.count; i += 3) {
    const density = (j: number) => texel(i).distanceTo(texel(j)) / point(i).distanceTo(point(j))
    const a = density(i + 1),
      b = density(i + 2)
    if (cloth) assert.ok(Math.abs(a / b - 1) < 0.0001, 'stretched awning weave')
    else assert.ok(Math.max(a, b) < 1.5, 'wood grain jumps across a bevel')
  }
}

test('town batches preserve wood and cloth UVs, and every street uses the same paving grid', () => {
  const scene = new T.Scene()
  const material = () => new T.MeshStandardMaterial({ vertexColors: true })
  const base = material()
  const shadows = new Set<string>()
  const finishes = {
    street: material(),
    lawn: material(),
    foliage: material(),
    roof: material(),
    wood: material(),
    cloth: material(),
    shade(x: number, z: number) {
      shadows.add([x, z].join())
    },
    ready: Promise.resolve([]),
    dispose() {},
  }
  const { occluders, animate, water: effects } = buildTown(scene, base, 'plaza', false, finishes)
  const water = scene.getObjectByName('Canal water')
  assert.ok(water instanceof T.Mesh && water.geometry instanceof T.PlaneGeometry)
  assert.ok(water.receiveShadow && !water.castShadow)
  const waterTint = water.geometry.getAttribute('color')
  const middle = water.geometry.parameters.widthSegments / 2
  assert.ok(waterTint.getY(0) > waterTint.getY(middle), 'the water is lighter at the banks')
  assert.ok(waterTint.getW(0) < waterTint.getW(middle), 'the shallows are clearer')
  assert.equal(water.geometry.parameters.height, 94)
  const basin = scene.getObjectByName('Fountain water')
  const jets = scene.getObjectByName('Fountain streams')
  const foam = scene.getObjectByName('Water contact foam')
  assert.ok(basin instanceof T.Mesh && jets instanceof T.Mesh && foam instanceof T.InstancedMesh)
  assert.equal(water.material, basin.material)
  assert.ok(water.material.transparent && water.material.roughness < 0.25)
  assert.ok(jets.material.transparent && jets.material.normalMap instanceof T.DataTexture)
  assert.equal(jets.material.normalMap, water.material.normalMap)
  animate(0)
  const initial = foam.instanceMatrix.array.slice()
  animate(1)
  assert.notDeepEqual(foam.instanceMatrix.array, initial, 'wakes must follow ducks')
  animate(0)
  assert.deepEqual(foam.instanceMatrix.array, initial)
  let released = false
  water.material.normalMap.addEventListener('dispose', () => {
    released = true
  })
  effects.dispose()
  assert.ok(released)

  const streets: T.Mesh[] = []
  scene.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    if (mesh.material === finishes.street) streets.push(mesh)
    if (mesh.material === finishes.wood) checkTextureScale(mesh.geometry, false)
    if (mesh.material !== base) assert.ok(mesh.geometry.attributes.uv.array.every(Number.isFinite))
  })
  for (const {
    position: { x, z },
  } of occluders)
    assert.ok(shadows.has([x, z].join()), 'missing ground shade')
  assert.equal(streets.length, 1)
  const { position, normal, uv, uv1 } = streets[0].geometry.attributes
  assert.equal(position.count, uv1.count)
  for (let i = 0; i < position.count; i++) {
    if (normal.getY(i) < 0.99) continue
    assert.equal(uv.getX(i), position.getX(i) / 4)
    assert.equal(uv.getY(i), -position.getZ(i) / 4)
    assert.ok(uv1.getX(i) >= 0 && uv1.getX(i) <= 1 && uv1.getY(i) >= 0 && uv1.getY(i) <= 1)
  }
  for (const plot of [0, 1]) {
    const shop = stall(scene, base, plot, finishes)
    for (const finish of [finishes.wood, finishes.cloth]) {
      const parts = shop.children.filter(
        (m): m is T.Mesh => m instanceof T.Mesh && m.material === finish,
      )
      assert.equal(parts.length, 1)
      const { position, uv } = parts[0].geometry.attributes
      assert.equal(uv.count, position.count)
      assert.ok(uv.array.every(Number.isFinite))
      checkTextureScale(parts[0].geometry, finish === finishes.cloth)
      if (finish === finishes.wood) {
        for (let i = 0; i < position.count; i++) {
          const t = (position.getZ(i) + 0.81) / 1.65
          const ceiling = 2.71 - 0.46 * t - 0.48 * t * (1 - t)
          assert.ok(position.getY(i) <= ceiling, 'support pokes through the canopy')
        }
      }
    }
  }
})

test('sun follows the walk, overhead shadows pause and unsupported HDR falls back to sky fill', () => {
  for (const quality of ['High', 'Medium', 'Low'] as const) {
    for (const hdr of [true, false]) {
      const renderer = {
        shadowMap: {},
        extensions: { has: (name: string) => hdr && name === 'EXT_color_buffer_float' },
      } as T.WebGLRenderer
      const scene = new T.Scene()
      const light = daylight(renderer, scene, 'winter', quality)
      const sun = scene.children.find((o): o is T.DirectionalLight => o instanceof T.DirectionalLight)!
      const sky = scene.environment
      assert.equal(!!sky, hdr && quality !== 'Low')
      assert.equal(
        scene.children.some((o) => o instanceof T.HemisphereLight),
        !sky,
      )
      assert.equal(sun.castShadow, quality !== 'Low')
      if (sun.castShadow) sun.shadow.map = new T.WebGLRenderTarget(1, 1)
      const aim = new T.Vector3(22, 1, -18)
      light.follow(aim, true)
      assert.equal(sun.shadow.intensity, 0)
      if (sun.castShadow) assert.equal(sun.shadow.autoUpdate, false)
      light.follow(aim, false)
      assert.equal(sun.shadow.autoUpdate, true)
      assert.ok(sun.shadow.intensity > 0 && sun.target.position.distanceTo(aim) < 0.05)
      let disposed = false
      sky?.addEventListener('dispose', () => {
        disposed = true
      })
      light.dispose()
      assert.equal(disposed, !!sky)
      assert.equal(scene.environment, null)
      assert.equal(scene.children.length, 0)
    }
  }
})
