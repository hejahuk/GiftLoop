import * as T from 'three'
import { kit } from './kit'
import { bridges, districts } from './walk'

const { sin, cos, PI } = Math
export function wildlife(
  scene: T.Scene,
  surface: T.MeshStandardMaterial,
  low: boolean,
  swimmers: T.Group[] = [],
) {
  const { group, shape, bake, white, dark, gold } = kit(surface, true)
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
  const ducks = [white, '#fff2c9'].map((color) => {
    const duck = group(scene)
    oval(duck, color, 0, 0, 0, 0.25, 0.21, 0.4)
    oval(duck, color, 0, 0.21, 0.19, 0.133, 0.2, 0.13)
    oval(duck, color, 0, 0.35, 0.23, 0.168)
    oval(duck, '#ff991f', 0, 0.32, 0.411, 0.106, 0.038, 0.121)
    oval(duck, color, 0, 0.1, -0.31, 0.144, 0.105, 0.22).rotation.x = 0.46
    for (const s of [-1, 1]) {
      oval(duck, dark, s * 0.115, 0.382, 0.35, 0.028)
      oval(duck, '#f0e5d5', s * 0.21, 0.061, -0.06, 0.078, 0.105, 0.25).rotation.x = 0.19
      if (!low)
        for (let k = 0; k < 3; k++)
          oval(
            duck,
            color,
            s * 0.261,
            0.06 + k * 0.035,
            -0.095,
            0.034,
            0.034,
            0.172 - k * 0.017,
          ).rotation.x = 0.22
    }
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
      swimmers.push(duck)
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
    oval(bunny, '#fff9ee', 0.069 * s, 0.345, 0.341, 0.085, 0.061, 0.056)
    oval(bunny, '#f4dfd2', 0.175 * s, 0.188, -0.139, 0.133, 0.168, 0.171)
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
    for (const s of [-1, 1]) {
      oval(bird, dark, 0.074 * s, 0.108, 0.221, 0.021)
      oval(bird, '#275985', s * 0.053, 0, -0.272, 0.05, 0.027, 0.148).rotation.y = -s * 0.21
    }
    oval(bird, gold, 0, 0.074, 0.282, 0.06, 0.034, 0.085)
    bake(bird)
    const wings = [-1, 1].map((side) => {
      const wing = group(bird)
      oval(wing, '#6fbbea', side * 0.218, 0.018, 0, 0.233, 0.045, 0.14)
      oval(wing, '#2d618b', side * 0.394, 0.025, -0.08, 0.169, 0.022, 0.083).rotation.y = side * 0.53
      if (!low)
        for (let i = 0; i < 4; i++)
          oval(
            wing,
            i % 2 ? '#376c9e' : '#5386b3',
            side * (0.23 + 0.059 * i),
            0.019,
            -0.129,
            0.046,
            0.019,
            0.115,
          ).rotation.y = -side * (0.4 + i * 0.17)
      bake(wing)
      return wing
    })
    return { bird, wings }
  })
  return (t: number) => {
    ponds.forEach(({ center, radius, pair }, i) =>
      pair.forEach((duck, j) => {
        const a = t * (0.95 / (radius + 0.5)) + 2 * i - 1.56 * j
        duck.position.set(
          5.5 + 0.61 * sin(a),
          -0.166 + sin(t * 2.8 + i + j) * 0.014,
          center + radius * cos(a),
        )
        duck.rotation.y = Math.atan2(0.61 * cos(a), -radius * sin(a))
        duck.rotation.z = 0.055 * sin(t * 2.4 + i + j)
      }),
    )
    rabbits.forEach(({ x, z, model }, i) => {
      const phase = t * 0.43 + i * 0.67,
        hop = Math.min(1, (phase % 1) * 1.8)
      const dir = Math.floor(phase) % 2 ? -1 : 1
      const stride = (3 * hop) % 1
      model.position.set(x + dir * (2 * hop - 1), 0.94 * stride * (1 - stride), z)
      model.rotation.y = ((dir * PI) / 2) * cos(PI * Math.max(0, ((phase % 1) - 0.75) / 0.25))
      model.rotation.x = -0.17 * sin(PI * 6 * hop)
      model.scale.y = 1 - 0.09 * Math.cos(PI * 6 * hop) * (hop < 1 ? 1 : 0)
    })
    birds.forEach(({ bird, wings }, i) => {
      const a = t * (0.68 - i * 0.042) + i * 0.62,
        r = 3.06 + i * 0.66
      bird.position.set(sin(a) * r, 3.13 + 0.34 * sin(3 * a) + i * 0.24, cos(a) * r)
      bird.rotation.set(0.1 * sin(3 * a), PI / 2 + a, -0.22, 'YXZ')
      const beat = 0.36 + 0.35 * sin(t * 2.7 + i)
      wings[0].rotation.z = sin(t * 14 + i) * beat - 0.12
      wings[1].rotation.z = -wings[0].rotation.z
    })
  }
}
