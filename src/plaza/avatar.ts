import * as T from 'three'
import { kit } from './kit'
import { plotColor } from './model'

function joint(parent: T.Object3D, x: number, y: number) {
  const bone = new T.Bone()
  bone.position.set(x, y, 0)
  parent.add(bone)
  return bone
}

export function makeAvatar(scene: T.Scene, surface: T.MeshStandardMaterial, plot: number) {
  const { group, shape, bake, ball, disc, box, white, dark, gold } = kit(surface, true)
  const bun = plot % 3 === 0
  const color = plot === 0 ? '#c8443e' : plotColor(plot)
  const skin = ['#ffb282', '#9f563a', '#e38a58', '#ffc39a'][plot % 4]
  const hair = plot === 0 ? '#422824' : ['#542d35', '#261f33', '#322336', '#be5f2c'][plot % 4]
  const denim = bun ? '#3b537a' : '#3e3b62'
  const cream = bun ? '#fff0d6' : white
  const sides = [-1, 1]
  const model = group(scene)
  const body = group(model)
  const hips = joint(body, 0, 0.54)
  const chest = joint(hips, 0, 0.1)
  const head = joint(chest, 0, 0.24)
  const eyes = group(head, 0, 0.21)

  // Bake one rigid mesh at a time so the village can instance each joint independently.
  const part = new T.Group()
  function attach(parent: T.Object3D) {
    bake(part)
    parent.add(part.children[0])
  }
  function bead(c: string, x: number, y: number, z: number, r: number, h = r, d = r) {
    const m = shape(part, new T.SphereGeometry(1, 8, 4), c, x, y, z)
    m.scale.set(r, h, d)
    return m
  }

  ball(part, color, 0, 0.022, 0, 0.264, 0.245, 0.225)
  disc(part, cream, 0, -0.112, 0, 0.236, 0.043, 0.21, 12).scale.z = 0.86
  box(part, cream, 0, 0.015, 0.218, bun ? 0.043 : 0.024, 0.176, 0.02, 0)
  if (bun)
    for (const side of sides)
      box(part, cream, side * 0.049, 0.142, 0.197, 0.044, 0.085, 0.024, 0).rotation.z = -side * 0.53
  bead(gold, 0, 0.065, 0.235, 0.031, 0.04, 0.019)
  attach(chest)

  const legs = sides.map((side) => {
    const thigh = joint(hips, side * 0.132, 0)
    const shin = joint(thigh, 0, -0.23)
    const foot = joint(shin, 0, -0.23)
    shape(part, new T.CapsuleGeometry(0.101, 0.17, 2, 8), denim, 0, -0.117, 0)
    attach(thigh)
    disc(part, denim, 0, -0.09, 0, 0.098, 0.21, 0.084, 8)
    disc(part, bun ? '#7892ad' : '#666490', 0, -0.139, 0, 0.095, 0.05, 0.095, 8)
    attach(shin)
    ball(part, cream, 0, 0.015, 0.04, 0.128, 0.093, 0.177)
    disc(part, bun ? '#e2d2ba' : '#fcdaa1', 0, -0.057, 0.04, 0.127, 0.046, 0.119, 12).scale.z = 1.39
    bead(color, 0, 0.06, 0.139, 0.086, 0.033, 0.031).rotation.x = 0.5
    attach(foot)
    return { thigh, shin, foot }
  })
  const arms = sides.map((side) => {
    const upper = joint(chest, side * 0.279, 0.165)
    const lower = joint(upper, 0, -0.2)
    const hand = joint(lower, 0, -0.2)
    shape(part, new T.CapsuleGeometry(0.102, 0.16, 2, 8), color, 0, -0.093, 0)
    attach(upper)
    disc(part, color, 0, -0.058, 0, 0.1, 0.157, 0.084, 8)
    disc(part, cream, 0, -0.124, 0, 0.09, 0.047, 0.086, 8)
    attach(lower)
    bead(skin, 0, 0, 0, 0.082, 0.096, 0.09)
    bead(skin, -side * 0.041, 0.015, 0.064, 0.038, 0.051)
    attach(hand)
    return { upper, lower, hand }
  })

  for (const side of sides) {
    bead(
      bun ? '#2e211d' : dark,
      side * 0.139,
      0,
      0.376,
      bun ? 0.055 : 0.037,
      bun ? 0.071 : 0.055,
      0.028,
    )
    bead(white, side * 0.139 - 0.013, 0.022, 0.4, bun ? 0.016 : 0.011)
  }
  attach(eyes)
  ball(part, hair, 0, 0.27, -0.05, 0.406, 0.4, 0.37)
  shape(part, new T.SphereGeometry(1, 16, 10), skin, 0, 0.205, 0.05).scale.set(0.38, 0.36, 0.35)
  for (const side of sides) {
    bead(skin, side * 0.366, 0.189, 0.034, 0.074)
    bead('#fb827b', side * 0.218, 0.142, 0.322, 0.054, 0.027, 0.036)
  }
  const smile = new T.QuadraticBezierCurve3(
    new T.Vector3(-0.054, 0.11, 0.386),
    new T.Vector3(0, 0.052, 0.39),
    new T.Vector3(0.054, 0.11, 0.386),
  )
  shape(part, new T.TubeGeometry(smile, 6, 0.012, 5), dark, 0, 0, 0)
  if (bun) {
    bead(skin, 0, 0.153, 0.392, 0.037, 0.033, 0.024)
    for (const side of sides)
      bead(hair, side * 0.144, 0.322, 0.362, 0.038, 0.011, 0.012).rotation.z = -side * 0.16
    ball(part, hair, 0.042, 0.726, -0.09, 0.2, 0.193, 0.18)
    ball(part, hair, -0.12, 0.482, 0.226, 0.264, 0.121, 0.153).rotation.z = 0.43
    ball(part, hair, 0.188, 0.502, 0.188, 0.188, 0.113, 0.172).rotation.z = -0.64
  } else if (plot % 3 === 1) {
    for (let j = -2; j <= 2; j++) ball(part, hair, j * 0.138, 0.52 - Math.abs(j) * 0.042, 0.206, 0.158)
    for (const side of sides) ball(part, gold, side * 0.401, 0.22, 0, 0.083, 0.14, 0.13)
    shape(part, new T.TorusGeometry(0.411, 0.039, 5, 16, Math.PI), gold, 0, 0.27, 0.008)
  } else {
    ball(part, color, 0, 0.457, -0.018, 0.43, 0.256, 0.405)
    ball(part, color, 0.05, 0.421, 0.304, 0.418, 0.051, 0.23)
    bead(white, 0, 0.705, 0, 0.057)
  }
  attach(head)
  return { model, body, hips, chest, head, eyes, legs, arms }
}

export type Avatar = ReturnType<typeof makeAvatar>
