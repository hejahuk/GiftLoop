import * as T from 'three'
import { kit } from './kit'
import { finishBox, projectGround, type TownFinishes } from './finishes'
import { wildlife } from './wildlife'
import type { Theme } from './model'
import { plots, bridges, trees, bounds, boulevard, districts, houses, lamps } from './walk'
const { PI, sin, cos } = Math
const stone = '#f9e6c1',
  wood = '#a45939',
  bark = '#824434',
  glass = '#468499'
const walls = ['#ffe6b1', '#fec2ab', '#dbebfa', '#fae6f1', '#f5dec5', '#f2eece']
const roofs = ['#cb4547', '#5586b4', '#398e82', '#a967a7', '#ed744f', '#58708f']
function townKit(surface: T.MeshStandardMaterial, finishes: TownFinishes) {
  const tools = kit(surface, true)
  function timber(...args: Parameters<typeof tools.box>) {
    const board = tools.box(...args)
    finishBox(board, finishes, 'wood')
    return board
  }
  return { ...tools, timber }
}
export function buildTown(
  scene: T.Scene,
  surface: T.MeshStandardMaterial,
  theme: Theme,
  low: boolean,
  finishes: TownFinishes,
) {
  const { group, box, timber, disc, ball, ring, shape, bake, gift, tube, white, pink, gold } = townKit(
    surface,
    finishes,
  )
  const snow = theme === 'winter',
    party = theme === 'party',
    campus = theme === 'campus'
  const green = snow ? '#e1f4ff' : party ? '#fff3d7' : '#ffffff',
    turf = snow ? '#bedae7' : '#99ac89'
  const path = snow ? '#eff6ff' : '#fffaef'
  const earth = group(scene)
  const occluders: T.Group[] = []
  const sails: T.Group[] = []
  for (const { x, z } of plots) finishes.shade(x, z, 1.75, 1.04)
  box(earth, '#46c3dc', 5.5, -0.34, 0, 3.4, 0.22, 94, 0)
  for (const side of [-1, 1]) {
    const breadth = side < 0 ? 52 : 42,
      edge = 5.5 + side * 1.32
    box(earth, green, edge + (side * breadth) / 2, -0.56, 0, breadth, 1, 94, 0).material = finishes.lawn
    for (let k = -38; k <= 38; k++)
      box(earth, turf, edge, -0.23, k * 1.01, 0.38, 0.39, 1, 0).material = finishes.street
  }
  // Main boulevards join the small market streets on both banks.
  function lane(points: number[][], width: number) {
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1],
        [u, v] = points[i],
        d = Math.hypot(x - u, z - v)
      const strip = group(earth, (x + u) / 2, -0.062, (z + v) / 2)
      strip.rotation.y = Math.atan2(u - x, v - z)
      box(strip, path, 0, 0, 0, width, 0.08, d, 0).material = finishes.street
      for (const side of i === 1 ? [-1, 1] : [1]) {
        const cap = shape(strip, new T.CircleGeometry(width / 2, 16), path, 0, 0.041, (side * d) / 2)
        cap.rotation.x = -PI / 2
        cap.material = finishes.street
      }
    }
  }
  for (const side of [-1, 1]) {
    for (const x of [12 * side, boulevard.x * side])
      lane(
        [
          [x, -boulevard.z],
          [x, boulevard.z],
        ],
        2.25,
      )
    for (const z of [side * boulevard.z, side < 0 ? -12 : 10]) {
      lane(
        [
          [-boulevard.x, z],
          [3.65, z],
        ],
        2.28,
      )
      lane(
        [
          [7.35, z],
          [boulevard.x, z],
        ],
        2.28,
      )
    }
    lane(
      [
        [8.4, side * 14],
        [8.4, side * boulevard.z],
      ],
      1.75,
    )
    lane(
      [
        [3.55, side * 7],
        [3.55, side * boulevard.z],
      ],
      1.5,
    )
  }
  for (const [x, z] of districts) {
    const west = x === -4 ? -12 : x < 0 ? -boulevard.x : 8.4,
      east = x === -4 ? 3.65 : x < 0 ? -12 : boulevard.x
    for (const dz of [-5, 1, 7])
      lane(
        [
          [west, z + dz],
          [east, z + dz],
        ],
        1.88,
      )
    if (x !== -4)
      lane(
        [
          [x - 2, z - 9.5],
          [x - 2, z + 9.5],
        ],
        1.42,
      )
  }
  lane(
    [
      [-3, 10],
      [-2.55, 6.65],
      [-2.6, 2],
      [-2.8, -1.5],
      [-3.3, -4.65],
      [-2.2, -8.8],
    ],
    2.2,
  )
  lane(
    [
      [-12, 4.82],
      [-8.15, 5.07],
      [-5.25, 4],
      [-2.45, 2.4],
      [0.4, 2.38],
      [3.65, 1.65],
    ],
    2.12,
  )
  lane(
    [
      [-11.7, -1.93],
      [-8.25, -1.7],
      [-5.9, -2.86],
      [-3.35, -4.55],
      [3.59, -4.6],
    ],
    1.86,
  )
  lane(
    [
      [-2.4, 6.67],
      [3.67, 6.61],
    ],
    1.93,
  )
  lane(
    [
      [2.4, 6.8],
      [2.27, 1.4],
      [2.43, -1.63],
      [0.44, -2.76],
      [-3.2, -2.42],
    ],
    1.75,
  )
  lane(
    [
      [-8.21, -5.2],
      [-8.06, 0.8],
      [-7.35, 5.2],
    ],
    1.75,
  )
  lane(
    [
      [9, -8],
      [9, -4.6],
      [8.04, 0.67],
      [8.1, 4.08],
      [9.8, 7.05],
    ],
    1.85,
  )
  for (const z of bridges) {
    if (Math.abs(z) < 9)
      lane(
        [
          [7.6, z],
          [10, z],
        ],
        1.77,
      )
    const crossing = group(earth, 5.5, 0, z)
    for (let j = -6; j <= 6; j++) {
      const lift = 0.13 * (1 - Math.pow(j / 6, 2))
      timber(crossing, j % 2 ? '#bd865b' : '#d99e70', j * 0.313, lift - 0.049, 0, 0.3, 0.15, 2.4, 0)
    }
    for (const side of [-1, 1]) {
      for (const x of [-1.72, -0.86, 0, 0.86, 1.72]) {
        timber(crossing, wood, x, 0.25, side * 1.19, 0.118, 0.66, 0.118, 0)
        disc(crossing, gold, x, 0.612, side * 1.19, 0.053, 0.11, 0.105, 6)
      }
      timber(crossing, wood, 0, 0.53, side * 1.19, 3.68, 0.11, 0.116, 0.025)
    }
  }
  finishes.shade(0, 0, 2.17)
  disc(earth, path, 0, -0.043, 0, 3.19, 0.06, 3.19, 48).material = finishes.street
  ring(earth, '#dcac70', 0, -0.02, 0, 2.95, 0.042)
  disc(earth, '#d99b7c', 0, 0.16, 0, 1.38, 0.355, 1.46, 32)
  disc(earth, white, 0, 0.347, 0, 1.48, 0.18, 1.49)
  disc(earth, '#3cd3e7', 0, 0.439, 0, 1.36, 0.03)
  ring(earth, stone, 0, 0.434, 0, 1.419, 0.075)
  disc(earth, '#8d78de', 0, 0.674, 0, 0.6, 0.47, 0.72)
  disc(earth, white, 0, 0.967, 0, 0.736, 0.15)
  for (let j = 0; j < 8; j++) {
    const a = (j * PI) / 4
    tube(
      earth,
      '#75e8fa',
      new T.QuadraticBezierCurve3(
        new T.Vector3(0, 0.91, 0),
        new T.Vector3(0.95 * sin(a), 1.58, 0.95 * cos(a)),
        new T.Vector3(1.16 * sin(a), 0.44, 1.16 * cos(a)),
      ),
      0.04,
    )
  }
  const statue = group(scene, 0, 1.13, 0)
  gift(statue, 0, 0, 0, 1.18, pink, gold, true)
  bake(statue)
  const ripples = group(scene)
  for (let j = 0; j < 160; j++)
    box(
      ripples,
      '#aaf4ff',
      5.5 + cos(j * 2.45) * 1,
      -0.211,
      j * 0.42 - 34,
      0.22 + sin(j) * 0.18,
      0.012,
      0.049,
      0,
    )
  bake(ripples)
  const designs = new Map<number, T.Group>()
  function cottage(x: number, z: number, index: number, yaw = 0, large = false) {
    const key = large ? 6 : index % 6
    let h = designs.get(key)?.clone()
    if (!h) {
      h = group(scene)
      const body = walls[index % walls.length],
        roof = snow ? white : roofs[index % roofs.length],
        height = large ? 4.18 : 2.62 + (index % 3) * 0.26
      box(h, body, 0, height * 0.5, 0, 3.34, height, 2.78, 0)
      timber(h, wood, 0, 0.184, 0, 3.43, 0.27, 2.83, 0)
      timber(h, wood, 0, height - 0.14, 0, 3.52, 0.16, 2.9, 0)
      const peak = shape(h, new T.CylinderGeometry(1.83, 1.83, 3.28, 3), body, 0, height - 0.596, 0)
      peak.rotation.set(0, 0, PI / 2)
      peak.rotateY(PI / 2)
      for (const side of [-1, 1]) {
        timber(h, wood, side * 1.579, height * 0.5, 1.406, 0.143, height, 0.115, 0)
        const slope = box(h, roof, 0, height + 0.469, side * 0.782, 3.84, 0.258, 2.029, 0)
        slope.rotation.x = side * 0.633
        slope.material = finishes.roof
        if (side < 0) slope.rotateY(PI)
        box(h, roof, 0, height - 0.099, side * 1.617, 3.936, 0.156, 0.194, 0)
        const px = side * 1.017
        box(h, white, px, 1.33, 1.425, 0.812, 1.024, 0.155, 0)
        box(h, glass, px, 1.33, 1.522, 0.685, 0.92, 0.06, 0)
        box(h, white, px, 1.33, 1.566, 0.069, 1, 0.06, 0)
        box(h, white, px, 1.33, 1.566, 0.772, 0.064, 0.06, 0)
        timber(h, wood, px, 0.843, 1.575, 0.87, 0.208, 0.361, 0)
        for (let j = -1; j <= 1; j++)
          shape(
            h,
            new T.IcosahedronGeometry(0.14),
            [gold, '#ff768a', '#55af77'][j + 1],
            px + j * 0.25,
            0.994,
            1.6,
          )
      }
      timber(h, wood, 0, 0.91, 1.425, 1, 1.97, 0.144, 0)
      timber(h, roofs[(index + 2) % 6], 0, 0.884, 1.538, 0.806, 1.79, 0.15, 0)
      shape(h, new T.IcosahedronGeometry(0.069), gold, 0.268, 0.814, 1.629)
      box(h, stone, 0, 0.098, 1.73, 1.28, 0.188, 0.6, 0)
      box(h, body, -1.065, height + 0.69, -0.76, 0.451, 1.6, 0.478, 0)
      box(h, roof, -1.065, height + 1.48, -0.76, 0.626, 0.205, 0.639, 0)
      if (large) {
        box(h, body, 0, height + 1.34, 0, 1.66, 2.73, 1.49, 0)
        disc(h, roof, 0, height + 3.34, 0, 0, 1.74, 1.6, 4).rotation.y = PI * 0.25
        disc(h, white, 0, height + 1.99, 0.77, 0.586, 0.15).rotation.x = PI / 2
        box(h, bark, 0, height + 2.153, 0.863, 0.064, 0.361, 0.041, 0)
        box(h, bark, 0.125, height + 1.998, 0.866, 0.288, 0.069, 0.047, 0)
        disc(h, wood, 0, height + 4.4, 0, 0.04, 1)
        box(h, pink, 0.36, height + 4.622, 0, 0.72, 0.414, 0.051, 0)
      }
      bake(h)
      designs.set(key, h)
    } else scene.add(h)
    h.position.set(x, -0.058, z)
    h.rotation.y = yaw
    finishes.shade(x, z, 3.04, 2.58, yaw)
    occluders.push(h)
  }
  for (const [i, [x, z]] of houses.entries()) {
    if ((x === -22 && z === -1) || (x === 22 && z === -21) || (x === -18 && z === 19)) {
      const mill = group(scene, x, 0, z)
      finishes.shade(x, z, 2.58)
      disc(mill, stone, 0, 2.15, 0, 1.08, 4.42, 1.67, 12)
      disc(mill, snow ? white : roofs[i % 6], 0, 5.08, 0, 0.07, 1.69, 1.47, 12)
      box(mill, bark, 0, 0.86, 1.57, 0.77, 1.75, 0.26, 0)
      ball(mill, gold, 0.236, 0.89, 1.712, 0.074)
      disc(mill, bark, 0, 3.7, 1.32, 0.126, 0.92, 0.138, 8).rotation.x = PI / 2
      bake(mill)
      const wheel = group(mill, 0, 3.7, 1.85)
      for (let j = 0; j < 4; j++) {
        const arm = group(wheel)
        arm.rotation.z = (j * PI) / 2
        box(arm, wood, 0, 1.16, 0, 0.095, 2.35, 0.078, 0)
        box(arm, white, 0.27, 1.63, 0, 0.46, 1.42, 0.052, 0)
        box(arm, pink, 0.27, 2.19, 0.03, 0.46, 0.12, 0.052, 0)
      }
      ball(wheel, gold, 0, 0, 0.06, 0.23)
      bake(wheel)
      sails.push(wheel)
      occluders.push(mill)
    } else cottage(x, z, i, 0, i === 2 || (x === 30 && z === 19))
  }
  for (const side of [-1, 1]) {
    for (let i = -6; i <= 6; i++) {
      const u = i * 5.5
      if (i !== 1 && i % 3 !== 0) cottage(u, side * (bounds.z + 2.6), i + 8, side < 0 ? 0 : PI)
      if (i % 3 !== 1) cottage(side * (bounds.x + 2.6), i * 4.68, i + 7, (-side * PI) / 2)
    }
  }
  const groves = new Map<number, T.Group>()
  function tree(x: number, z: number, scale: number, i: number) {
    const key = snow ? 0 : x > 12 && z > 8 ? 1 : x < -12 && z > 8 ? 2 : (i % 3) + 3
    let g = groves.get(key)?.clone()
    if (!g) {
      g = group(scene)
      disc(g, wood, 0, 0.811, 0, 0.129, 1.69, 0.186, 8)
      const color =
        party || key === 1 ? '#f587b8' : campus || key === 2 ? '#ef9438' : i % 2 ? '#60b353' : '#3da874'
      if (key === 4 || snow) {
        for (let k = 0; k < 3; k++)
          disc(
            g,
            k === 2 && snow ? white : color,
            0,
            1.58 + k * 0.684,
            0,
            0.053,
            1.55,
            1.082 - k * 0.17,
            10,
          )
      } else {
        const leaf = key === 1 || party ? '#ffbeda' : key === 2 || campus ? '#ffca55' : '#8ccc4d'
        shape(g, new T.IcosahedronGeometry(1, 1), color, 0, 1.98, 0).scale.set(0.95, 1.25, 0.96)
        shape(g, new T.IcosahedronGeometry(0.73, 1), leaf, 0.46, 2.1, 0.23).scale.y = 1.14
        for (let k = -1; k < 2; k++)
          shape(
            g,
            new T.IcosahedronGeometry(0.14),
            key === 1 ? white : key === 3 ? '#fb6550' : gold,
            k * 0.5,
            1.95 + sin(k * 4) * 0.589,
            0.91 - Math.abs(k) * 0.11,
          )
      }
      bake(g)
      groves.set(key, g)
    } else scene.add(g)
    g.position.set(x, 0, z)
    g.scale.setScalar(scale)
    finishes.shade(x, z, 1.06 * scale)
    occluders.push(g)
  }
  trees.forEach(([x, z], i) => {
    tree(x, z, 0.86 + (i % 3) * 0.09, i)
    if (low && i % 2 === 0) return
    for (let k = 0; k < 3; k++) {
      shape(earth, new T.IcosahedronGeometry(0.156), '#42934c', x + k * 0.176, 0.055, z + 0.44)
      shape(
        earth,
        new T.IcosahedronGeometry(0.079),
        [white, pink, gold][k],
        x + k * 0.17,
        0.178 + k * 0.03,
        z + 0.44,
      )
    }
  })
  for (const side of [-1, 1])
    for (let i = -7; i <= 7; i++) {
      if (i !== 1) tree(i * 5.5 + 2.5, (bounds.z + 0.85) * side, 1.12 + 0.16 * cos(i), Math.abs(i))
      tree((bounds.x + 0.94) * side, i * 4.68 + 2.35, 1.17 + 0.26 * sin(i * 2), Math.abs(i))
      for (const swap of [false, true])
        shape(
          earth,
          new T.IcosahedronGeometry(1, 1),
          i % 2 ? '#8bc981' : '#76b798',
          swap ? i * 6 : 46 * side,
          -0.64,
          swap ? 42 * side : i * 5.5,
        ).scale.set(6.4, 6 + 2 * sin(i * 7), 6.8)
    }
  for (const [x, z] of lamps) {
    finishes.shade(x, z, 0.36)
    disc(earth, '#374763', x, 1.145, z, 0.055, 2.35, 0.089, 10)
    disc(earth, '#374763', x, 2.293, z, 0.249, 0.148, 0.16, 6)
    box(earth, '#ffe084', x, 2.55, z, 0.3, 0.43, 0.3, 0.031)
    disc(earth, '#374763', x, 2.87, z, 0.063, 0.286, 0.316, 6)
    ball(earth, gold, x, 3.031, z, 0.072)
  }
  for (let i = 0; i < 2; i++) {
    const z = i ? -6.61 : 7.94,
      x = i ? -4.8 : -10.69
    for (const side of [0, 1]) disc(earth, wood, x + side * 7.88, 1.83, z, 0.065, 3.66, 0.073, 8)
    tube(
      earth,
      wood,
      new T.QuadraticBezierCurve3(
        new T.Vector3(x, 3.61, z),
        new T.Vector3(x + 3.94, 2.51, z),
        new T.Vector3(x + 7.88, 3.61, z),
      ),
      0.019,
    )
    for (let k = 1; k <= 12; k++) {
      const a = k / 13
      disc(
        earth,
        [pink, white, '#7661e8', gold][k % 4],
        x + a * 7.88,
        3.4 - a * (1 - a) * 2.2,
        z,
        0.254,
        0.44,
        0,
        3,
      )
    }
  }
  bake(earth)
  projectGround(earth, finishes)
  const animals = wildlife(scene, surface, low)
  function animate(t: number) {
    for (const wheel of sails) wheel.rotation.z = 0.62 + t * 0.48
    animals(t)
  }
  return { statue, ripples, animate, occluders }
}

export function stall(
  scene: T.Scene,
  surface: T.MeshStandardMaterial,
  plot: number,
  color: string,
  occupied: boolean,
  withOffer: boolean,
  finishes: TownFinishes,
) {
  const { group, box, timber, shape, gift, bake, white, gold } = townKit(surface, finishes)
  const { x, z } = plots[plot]
  const shop = group(scene, x, 0, z)
  const accent = occupied
    ? color
    : ['#d16655', '#517ac4', '#46a585', '#df8945', '#5588b3', '#a878c9', '#57a874', '#d6717c'][plot % 8]
  timber(shop, wood, 0, 0.449, 0, 2.016, 0.865, 1.02, 0)
  for (let n = -3; n <= 3; n++) timber(shop, '#e6a362', n * 0.271, 0.456, 0.532, 0.242, 0.771, 0.039, 0)
  timber(shop, '#ffe0a3', 0, 0.929, 0, 2.268, 0.158, 1.18, 0)
  for (const side of [-1, 1]) timber(shop, bark, side * 0.962, 1.55, -0.376, 0.138, 2.92, 0.149, 0)
  for (let j = -3; j <= 3; j++) {
    const c = j % 2 ? accent : white
    const panel = box(shop, c, j * 0.357, 2.364, -0.034, 0.357, 0.173, 1.658, 0)
    panel.rotation.x = 0.292
    finishBox(panel, finishes, 'cloth')
    const valance = box(shop, c, j * 0.357, 2.02, 0.764, 0.357, 0.312, 0.109, 0)
    finishBox(valance, finishes, 'cloth')
  }
  if (!occupied) {
    for (let j = -1; j <= 1; j++) {
      timber(shop, wood, j * 0.61, 1.136, 0, 0.541, 0.258, 0.64, 0)
      for (let k = -1; k <= 1; k++)
        shape(
          shop,
          new T.IcosahedronGeometry(0.145),
          ['#f89336', '#7ec453', '#ef5764'][j + 1],
          j * 0.61 + k * 0.146,
          1.297,
          k * 0.153,
        )
    }
  }
  const parcel = group(scene, x, 1.028, z + 0.11)
  if (withOffer) gift(parcel, 0, 0, 0, 0.665, color, gold)
  bake(shop)
  bake(parcel)
  return { parcel, shop }
}
