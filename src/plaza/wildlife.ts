import * as T from 'three'
import { kit } from './kit'
import { bridges, districts } from './walk'

const { sin, cos, PI } = Math
export function wildlife(scene: T.Scene, surface: T.MeshStandardMaterial, low: boolean) {
  const { group, shape, bake, box, disc, white, dark, gold } = kit(surface, true)
  function oval(
    parent: T.Group,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h = w,
    d = w,
  ) {
    const body = shape(parent, new T.IcosahedronGeometry(1, w > 0.1 ? 1 : 0), color, x, y, z)
    body.scale.set(w, h, d)
    return body
  }
  const ducks = [white, gold].map((color) => {
    const duck = group(scene)
    oval(duck, color, 0, 0, 0, 0.25, 0.21, 0.4)
    oval(duck, color, 0, 0.24, 0.22, 0.196)
    oval(duck, '#ff8c20', 0, 0.2, 0.433, 0.115, 0.044, 0.127)
    oval(duck, color, 0, 0.1, -0.31, 0.144, 0.105, 0.22).rotation.x = 0.46
    for (const s of [-1, 1]) {
      oval(duck, dark, s * 0.115, 0.274, 0.372, 0.036)
      oval(duck, '#f8dda1', s * 0.215, 0.032, -0.05, 0.06, 0.105, 0.218)
    }
    disc(duck, '#bdf5f6', 0, -0.058, -0.08, 0.31, 0.01, 0.31, 16).scale.z = 1.6
    bake(duck)
    duck.removeFromParent()
    return duck
  })
  const ponds = bridges.slice(1).flatMap((b, i) => {
    const span = b - bridges[i]
    if (span < 4.28) return []
    const pair = ducks.map((model, j) => {
      const duck = model.clone()
      duck.scale.setScalar(j ? 0.68 : 1)
      scene.add(duck)
      return duck
    })
    return [{ center: b - span / 2, radius: (span - 3.78) / 2, pair }]
  })
  const bunny = group(scene)
  oval(bunny, white, 0, 0.24, -0.07, 0.253, 0.251, 0.289)
  oval(bunny, white, 0, 0.4, 0.15, 0.24, 0.224, 0.213)
  oval(bunny, '#ffd7c8', 0, 0.253, -0.368, 0.112)
  oval(bunny, '#f6808b', 0, 0.378, 0.364, 0.043, 0.028, 0.023)
  for (const s of [-1, 1]) {
    oval(bunny, white, s * 0.125, 0.689, 0.081, 0.083, 0.252, 0.075).rotation.z = -0.21 * s
    oval(bunny, '#ffa2b1', s * 0.133, 0.712, 0.128, 0.046, 0.172, 0.046).rotation.z = -0.21 * s
    oval(bunny, dark, 0.101 * s, 0.437, 0.342, 0.032, 0.043, 0.028)
    oval(bunny, white, s * 0.15, 0.08, -0.116, 0.145, 0.098, 0.194)
    oval(bunny, white, s * 0.094, 0.069, 0.168, 0.083, 0.077, 0.128)
  }
  bake(bunny)
  bunny.removeFromParent()
  const rabbits = [[-2.65, 2.68], [0.08, -2.45], ...districts.map(([x, z]) => [x, z + 1.83])].map(
    ([x, z]) => {
      const model = bunny.clone()
      scene.add(model)
      return { x, z, model }
    },
  )
  const birds = Array.from({ length: low ? 2 : 4 }, () => {
    const bird = group(scene)
    oval(bird, '#3f759f', 0, 0, 0, 0.116, 0.104, 0.228)
    oval(bird, white, 0, -0.034, 0.084, 0.109, 0.092, 0.158)
    oval(bird, '#3871a1', 0, 0.078, 0.164, 0.1)
    oval(bird, gold, 0, 0.074, 0.282, 0.06, 0.034, 0.085)
    box(bird, '#2c537a', 0, 0, -0.23, 0.156, 0.036, 0.19, 0).rotation.x = 0.23
    bake(bird)
    const wings = [-1, 1].map((side) => {
      const wing = group(bird)
      oval(wing, '#6fbbea', side * 0.218, 0.018, 0, 0.233, 0.045, 0.14)
      oval(wing, '#2d618b', side * 0.394, 0.025, -0.08, 0.169, 0.022, 0.083).rotation.y = side * 0.53
      bake(wing)
      return wing
    })
    return { bird, wings }
  })
  return (t: number) => {
    ponds.forEach(({ center, radius, pair }, i) =>
      pair.forEach((duck, j) => {
        const a = t * 0.68 + 2 * i - 1.56 * j
        duck.position.set(
          5.5 + 0.61 * sin(a),
          -0.154 + sin(t * 3 + i) * 0.014,
          center + radius * cos(a),
        )
        duck.rotation.y = Math.atan2(0.61 * cos(a), -radius * sin(a))
      }),
    )
    rabbits.forEach(({ x, z, model }, i) => {
      const phase = t * 0.64 + i * 0.67,
        hop = Math.min(1, (phase % 1) * 1.6)
      const dir = Math.floor(phase) % 2 ? -1 : 1
      model.position.set(x - dir * cos(PI * hop), 0.254 * Math.abs(sin(PI * 3 * hop)), z)
      model.rotation.y = ((dir * PI) / 2) * cos(PI * Math.max(0, ((phase % 1) - 0.625) / 0.375))
      model.rotation.x = -0.17 * sin(PI * 6 * hop)
    })
    birds.forEach(({ bird, wings }, i) => {
      const a = t * 0.74 + i * 0.52,
        r = 3.06 + i * 0.66
      bird.position.set(sin(a) * r, 3.13 + 0.34 * sin(3 * a) + i * 0.24, cos(a) * r)
      bird.rotation.y = PI / 2 + a
      wings[0].rotation.z = sin(t * 13 + i) * 0.68
      wings[1].rotation.z = -wings[0].rotation.z
    })
  }
}
