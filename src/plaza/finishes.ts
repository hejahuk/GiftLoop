import * as T from 'three'
import type { Quality, Theme } from './model'

// A single world-space occlusion map grounds static objects, even without shadow maps.
const span = 100
function groundOcclusion(size: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, size, size)
  const scale = size / span
  function shade(x: number, z: number, w: number, d = w, yaw = 0) {
    ctx.setTransform(scale, 0, 0, scale, size / 2 + x * scale, size / 2 + z * scale)
    ctx.rotate(-yaw)
    ctx.scale(w, d)
    const falloff = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    falloff.addColorStop(0, '#141414')
    falloff.addColorStop(0.55, '#303030')
    falloff.addColorStop(1, 'transparent')
    ctx.fillStyle = falloff
    ctx.fillRect(-1, -1, 2, 2)
  }
  const texture = new T.CanvasTexture(canvas)
  texture.channel = 1
  texture.flipY = false
  return { texture, shade }
}

type Finish = 'stone' | 'meadow' | 'oak' | 'canvas' | 'tiles'

export function townFinishes(quality: Quality, theme: Theme) {
  const low = quality === 'Low'
  const snow = theme === 'winter'
  const { texture: occlusion, shade } = groundOcclusion(low ? 512 : 1024)
  const loader = new T.TextureLoader()
  const textures = new Set<T.Texture>([occlusion])
  const materials: T.MeshStandardMaterial[] = []
  const pending: Promise<void>[] = []
  let disposed = false
  function load(name: Finish, channel: 'color' | 'normal' | 'rough') {
    const url = new URL(`./finishes/${name}-${channel}.webp`, import.meta.url)
    return loader
      .loadAsync(url.href)
      .then((texture) => {
        if (disposed) {
          texture.dispose()
          return null
        }
        texture.wrapS = texture.wrapT = T.RepeatWrapping
        texture.anisotropy = low ? 1 : quality === 'High' ? 4 : 2
        if (channel === 'color') texture.colorSpace = T.SRGBColorSpace
        textures.add(texture)
        return texture
      })
      .catch(() => null)
  }
  function finish(name: Finish, relief: number, roughness: number) {
    const ground = name === 'meadow' || name === 'stone'
    const white = snow && (name === 'meadow' || name === 'tiles')
    const m = new T.MeshStandardMaterial({
      name,
      color: name === 'meadow' && !snow ? 0x85af59 : name === 'stone' ? 0xd9c8ac : 0xffffff,
      vertexColors: true,
      roughness,
      normalScale: new T.Vector2(relief, relief),
      aoMap: ground ? occlusion : null,
    })
    materials.push(m)
    // Show the original tint immediately. Apply all available maps in one shader change.
    pending.push(
      Promise.all([
        white ? null : load(name, 'color'),
        low ? null : load(name, 'normal'),
        low ? null : load(name, 'rough'),
      ]).then(([map, normalMap, roughnessMap]) => {
        if (disposed) return
        m.map = map
        if (map) m.color.set(0xffffff)
        m.normalMap = normalMap
        m.roughnessMap = roughnessMap
        if (roughnessMap) m.roughness = 1
        m.needsUpdate = true
      }),
    )
    return m
  }
  return {
    shade,
    street: finish('stone', snow ? 0.45 : 0.76, 0.78),
    lawn: finish('meadow', snow ? 0.26 : 0.72, 0.94),
    wood: finish('oak', 0.93, 0.66),
    cloth: finish('canvas', 0.72, 0.88),
    roof: finish('tiles', 0.8, 0.74),
    ready: Promise.all(pending),
    dispose() {
      disposed = true
      textures.forEach((texture) => texture.dispose())
      materials.forEach((material) => material.dispose())
    },
  }
}

export type TownFinishes = ReturnType<typeof townFinishes>

// Project after baking. Curves, end caps and intersections share the same stone grid.
export function projectGround(earth: T.Group, finishes: TownFinishes) {
  for (const mesh of earth.children) {
    if (!(mesh instanceof T.Mesh)) continue
    if (mesh.material !== finishes.street && mesh.material !== finishes.lawn) continue
    const { position, normal, uv } = mesh.geometry.attributes
    const uv1 = new T.BufferAttribute(new Float32Array(position.count * 2), 2)
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        z = position.getZ(i)
      // Project vertical edges along the wall rather than stretching the top row.
      if (Math.abs(normal.getY(i)) > 0.5) uv.setXY(i, x / 4, -z / 4)
      else uv.setXY(i, (Math.abs(normal.getX(i)) > 0.5 ? z : x) / 4, position.getY(i) / 4)
      uv1.setXY(i, x / span + 0.5, z / span + 0.5)
    }
    mesh.geometry.setAttribute('uv1', uv1)
    mesh.castShadow = false
  }
}

// Keep the weave square on every face and the wood grain parallel to each board.
export function finishBox(mesh: T.Mesh, finishes: TownFinishes, kind: 'wood' | 'cloth') {
  if (!(mesh.geometry instanceof T.BoxGeometry)) return
  mesh.material = finishes[kind]
  const { position, uv } = mesh.geometry.attributes
  const { width: w, height: h, depth: d } = mesh.geometry.parameters
  const offset = mesh.position.x * 0.73 + mesh.position.z * 0.23 + mesh.position.y * 0.37
  for (let i = 0; i < position.count; i++) {
    // Kit boxes have equal X, Y and Z face pairs. Bevel normals vary within a single face.
    const axis = Math.floor((i * 3) / position.count)
    const a = axis === 0 ? d : w,
      b = axis === 1 ? d : h
    const u = uv.getX(i) * a,
      v = uv.getY(i) * b
    if (kind === 'cloth') uv.setXY(i, u / w, v / w)
    else uv.setXY(i, (a >= b ? u : v) / 2.4 + offset, (a >= b ? v : u) / 1.1 + offset)
  }
}
