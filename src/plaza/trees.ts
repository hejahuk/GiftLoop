import * as T from 'three'
import { kit } from './kit'
import type { Theme } from './model'

const { sin, cos, PI } = Math
const up = new T.Vector3(0, 1, 0)

export function growTree(
  g: T.Group,
  surface: T.MeshStandardMaterial,
  theme: Theme,
  low: boolean,
  key: number,
) {
  const { shape } = kit(surface, true)
  const snow = theme === 'winter'
  const pine = snow || key === 4
  const pink = theme === 'party' || key === 1
  const amber = theme === 'campus' || key === 2
  const palette = pink
    ? ['#a63f65', '#db6484', '#f18da2', '#ffb6be', '#ffdad5']
    : amber
      ? ['#9a421f', '#cf5c21', '#ef8831', '#ffb438', '#ffda68']
      : pine
        ? ['#203e2e', '#315b3e', '#497345', '#5e8a4f', '#83a259']
        : key === 3
          ? ['#284c30', '#426936', '#597e39', '#7da045', '#a7bd60']
          : ['#43572d', '#596f31', '#758e37', '#91a949', '#b0c665']

  // Two folded triangles per leaf leave room for a dense silhouette in the same batch.
  const blade = new T.PlaneGeometry()
  blade.setAttribute(
    'position',
    new T.Float32BufferAttribute([-1, 0, 0, 0, 0.25, -1, 0, 0.25, 1, 1, 0, 0], 3),
  )
  blade.computeVertexNormals()
  function addLeaf(parent: T.Mesh, tone: number, angle: number, radius: number, y: number) {
    const leaf = shape(parent, blade, palette[tone], radius * cos(angle), y, radius * sin(angle))
    leaf.scale.set(pine ? 0.32 : 0.29, 0.16, pine ? 0.085 : 0.18)
    leaf.rotation.set(0, -angle, pine ? -0.69 : -0.28 + 0.4 * sin(3 * angle))
  }

  function limb(a: T.Vector3, b: T.Vector3, base: number, tip: number) {
    const mid = a.clone().lerp(b, 0.5)
    const wood = new T.CylinderGeometry(tip, base, a.distanceTo(b), low ? 4 : 6, 1, true)
    const branch = shape(g, wood, '#71452e', mid.x, mid.y, mid.z)
    branch.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
  }
  const fork = new T.Vector3(0.09 * cos(key), 0.92, 0.09 * sin(key))
  limb(new T.Vector3(0, -0.12, 0), fork, 0.21, 0.14)
  limb(fork, new T.Vector3(0, pine ? 3.36 : 2.9, 0), 0.15, 0.045)
  if (!low) {
    for (let i = 0; i < 5; i++) {
      const angle = (i * 2 * PI) / 5 + key
      limb(
        new T.Vector3(0, 0.34, 0),
        new T.Vector3(0.43 * cos(angle), -0.06, 0.43 * sin(angle)),
        0.11,
        0.045,
      )
    }
  }

  if (pine) {
    const layers = snow ? (low ? 4 : 5) : low ? 5 : 7
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1)
      const radius = 1.04 - 0.71 * t
      const height = 1.05 - 0.25 * t
      const y = 0.79 + 2.08 * t
      const sides = low ? (i < 2 ? 10 : 8) : 20 - 2 * i
      const tier = new T.ConeGeometry(1, 1, sides, 2)
      const pos = tier.attributes.position
      // Fold the skirt into drooping sprays, keeping the seam and underside joined.
      for (let j = 0; j < pos.count; j++) {
        const x = pos.getX(j),
          z = pos.getZ(j)
        const r = Math.hypot(x, z)
        const angle = Math.atan2(z, x)
        const spray = cos((angle * sides) / 2 + (PI * sides) / 4) * (0.73 + 0.26 * sin(angle * 5 + i))
        const reach = 0.89 + 0.21 * spray + 0.1 * sin(3 * angle + i)
        const drop = 0.17 * spray + 0.08 * cos(3 * angle - i)
        pos.setXYZ(j, x * reach, pos.getY(j) - r * drop, z * reach)
      }
      tier.computeVertexNormals()
      const tone = Math.floor(t * 3)
      const bough = shape(g, tier, palette[tone], 0, y + height / 2, 0)
      bough.scale.set(radius, height, radius)
      bough.rotation.y = i * 2.4
      if (snow) {
        const cap = shape(g, tier.clone(), '#edf6ff', 0, bough.position.y + 0.14, 0)
        cap.rotation.y = bough.rotation.y
        cap.scale.set(radius * 0.92, height * 0.98, radius * 0.92)
      } else {
        const sprays = low ? 12 : 42
        for (let j = 0; j < sprays; j++) {
          const angle = j * 2.4 + i
          const r = 0.37 + 0.48 * (j / sprays) + 0.07 * sin(angle * 5)
          addLeaf(bough, tone + (j % 2), angle, r, 0.55 - r + 0.09 * cos(3 * angle))
        }
      }
    }
    return
  }

  function leaves(center: T.Vector3, angle: number, size: number, tone: number) {
    const geo = new T.IcosahedronGeometry(1)
    const { position, normal } = geo.attributes
    for (let i = 0; i < position.count; i++) {
      const v = new T.Vector3().fromBufferAttribute(position, i)
      const bump = 1 + 0.17 * sin(v.x * 5 + v.z * 7 + angle)
      position.setXYZ(i, v.x * bump, v.y + 0.18 * v.x, v.z * bump)
      normal.setXYZ(i, v.x, v.y + 0.24, v.z)
    }
    const crown = shape(g, geo, palette[tone], center.x, center.y, center.z)
    crown.rotation.y = -angle
    crown.scale.set(size * 1.1, size * 0.81, size)
    for (let j = 0; j < 8; j++) {
      const y = 0.07 + 0.12 * j
      const tint = T.MathUtils.clamp(tone + (j % 3) - 1, 0, 4)
      addLeaf(crown, tint, 0.37 * angle + j * 2.4, Math.sqrt(1 - y * y), y)
    }
  }
  const count = low ? 6 : 9
  for (let i = 0; i < count; i++) {
    const angle = key + i * 2.4
    const t = i / count
    const radius = 0.76 - 0.35 * t + 0.11 * sin(2 * angle)
    const tip = new T.Vector3(
      radius * cos(angle),
      1.59 + 1.23 * t + 0.13 * sin(angle),
      radius * sin(angle),
    )
    limb(fork.clone().addScaledVector(up, t), tip, 0.095 - 0.05 * t, 0.026)
    const tone = Math.floor(3 * t)
    leaves(tip, angle, 0.61 - 0.11 * t, tone + 1)
    if (!low) {
      for (const side of [-1, 1]) {
        const offset = angle + side * 1.29
        const bud = tip.clone().add(new T.Vector3(0.37 * cos(offset), side * 0.21, 0.37 * sin(offset)))
        leaves(bud, offset, 0.33, tone + 1 + side)
      }
    }
  }
  leaves(new T.Vector3(0, 2.98, 0), key, 0.59, 4)
}
