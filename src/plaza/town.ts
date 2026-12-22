import * as T from 'three'
import { kit } from './kit'
import type { Theme } from './model'
import { plots, bridges, trees } from './walk'
const { PI, sin, cos } = Math
const stone = '#f9e6c1',
  wood = '#a45939',
  bark = '#824434',
  glass = '#468499'
const walls = ['#ffe6b1', '#fec2ab', '#dbebfa', '#fae6f1', '#f5dec5', '#f2eece']
const roofs = ['#cb4547', '#5586b4', '#398e82', '#a967a7', '#ed744f', '#58708f']
export function buildTown(scene: T.Scene, surface: T.MeshStandardMaterial, theme: Theme, low: boolean) {
  const { group, box, disc, ball, ring, shape, bake, gift, tube, white, pink, gold } = kit(
    surface,
    true,
  )
  const snow = theme === 'winter',
    party = theme === 'party',
    campus = theme === 'campus'
  const green = snow ? '#e1f4ff' : party ? '#adc880' : '#8bc855',
    turf = snow ? '#bedae7' : '#63a557'
  const path = snow ? '#fffaff' : '#f6d79b'
  const earth = group(scene)
  box(earth, '#46c3dc', 5.5, -0.34, 0, 3.4, 0.22, 44, 0)
  for (const side of [-1, 1]) {
    const breadth = side < 0 ? 30 : 21,
      edge = 5.5 + side * 1.32
    box(earth, green, edge + (side * breadth) / 2, -0.56, 0, breadth, 1, 45, 0.08)
    for (let k = -13; k <= 13; k++) box(earth, turf, edge, -0.23, k * 1.01, 0.38, 0.39, 1, 0.06)
  }
  // Local paths weave between the market, the tree-lined west lane and three bridges.
  function lane(points: number[][], width: number) {
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1],
        [u, v] = points[i],
        d = Math.hypot(x - u, z - v)
      const strip = group(earth, (x + u) / 2, -0.062, (z + v) / 2)
      strip.rotation.y = Math.atan2(u - x, v - z)
      box(strip, path, 0, 0, 0, width, 0.08, d, 0)
      disc(strip, path, 0, 0.001, d / 2, width * 0.5, 0.08, width * 0.5, 16)
      if (i === 1) disc(strip, path, 0, 0.001, -d / 2, width * 0.5, 0.08, width * 0.5, 16)
      for (let j = 0; j < d * 1.35; j++)
        box(
          strip,
          j % 2 ? '#fbe3b4' : '#ebc589',
          sin(i + j * 3) * width * 0.33,
          0.046,
          j * 0.73 - d / 2,
          0.24,
          0.018,
          0.135,
          0.016,
        ).rotation.y = j * 0.93
    }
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
      box(crossing, j % 2 ? '#ce8851' : '#d99b67', j * 0.313, lift - 0.049, 0, 0.3, 0.15, 2.4, 0.027)
    }
    for (const side of [-1, 1]) {
      for (const x of [-1.72, -0.86, 0, 0.86, 1.72]) {
        box(crossing, wood, x, 0.25, side * 1.19, 0.118, 0.66, 0.118, 0)
        ball(crossing, gold, x, 0.612, side * 1.19, 0.095)
      }
      box(crossing, wood, 0, 0.53, side * 1.19, 3.68, 0.11, 0.116, 0.025)
    }
  }
  disc(earth, path, 0, -0.043, 0, 3.19, 0.06, 3.19, 48)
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
  for (let j = 0; j < 56; j++)
    box(
      ripples,
      '#aaf4ff',
      5.5 + cos(j * 2.45) * 1,
      -0.211,
      j * 0.42 - 12,
      0.22 + sin(j) * 0.18,
      0.012,
      0.049,
      0,
    )
  bake(ripples)
  function cottage(x: number, z: number, index: number, yaw = 0, large = false) {
    const h = group(earth, x, -0.058, z)
    h.rotation.y = yaw
    const body = walls[index % walls.length],
      roof = snow ? white : roofs[index % roofs.length],
      height = large ? 4.18 : 2.62 + (index % 3) * 0.26
    box(h, body, 0, height * 0.5, 0, 3.34, height, 2.78, 0.07)
    box(h, wood, 0, 0.184, 0, 3.43, 0.27, 2.83, 0.035)
    box(h, wood, 0, height - 0.14, 0, 3.52, 0.16, 2.9, 0.03)
    for (const side of [-1, 1]) {
      box(h, wood, side * 1.579, height * 0.5, 1.406, 0.143, height, 0.115, 0.025)
      box(h, roof, 0, height + 0.469, side * 0.782, 3.84, 0.258, 2.029, 0.046).rotation.x = side * 0.633
      box(h, roof, 0, height - 0.099, side * 1.617, 3.936, 0.156, 0.194, 0.045)
      const peak = shape(h, new T.CylinderGeometry(1.83, 1.83, 3.28, 3), body, 0, height - 0.596, 0)
      peak.rotation.set(0, 0, PI / 2)
      peak.rotateY(PI / 2)
      const px = side * 1.017
      box(h, white, px, 1.33, 1.425, 0.812, 1.024, 0.155, 0.033)
      box(h, glass, px, 1.33, 1.522, 0.685, 0.92, 0.06, 0.011)
      box(h, white, px, 1.33, 1.566, 0.069, 1, 0.06, 0)
      box(h, white, px, 1.33, 1.566, 0.772, 0.064, 0.06, 0)
      box(h, wood, px, 0.843, 1.575, 0.87, 0.208, 0.361, 0.024)
      for (let j = -1; j <= 1; j++)
        ball(h, [gold, '#ff768a', '#55af77'][j + 1], px + j * 0.25, 0.994, 1.6, 0.13)
    }
    box(h, wood, 0, 0.91, 1.425, 1, 1.97, 0.144, 0.06)
    box(h, roofs[(index + 2) % 6], 0, 0.884, 1.538, 0.806, 1.79, 0.15, 0.055)
    ball(h, gold, 0.268, 0.814, 1.629, 0.069)
    box(h, stone, 0, 0.098, 1.73, 1.28, 0.188, 0.6, 0.05)
    box(h, body, -1.065, height + 0.69, -0.76, 0.451, 1.6, 0.478, 0.03)
    box(h, roof, -1.065, height + 1.48, -0.76, 0.626, 0.205, 0.639, 0.04)
    if (large) {
      box(h, body, 0, height + 1.34, 0, 1.66, 2.73, 1.49, 0.05)
      disc(h, roof, 0, height + 3.34, 0, 0, 1.74, 1.6, 4).rotation.y = PI * 0.25
      disc(h, white, 0, height + 1.99, 0.77, 0.586, 0.15).rotation.x = PI / 2
      box(h, bark, 0, height + 2.153, 0.863, 0.064, 0.361, 0.041, 0)
      box(h, bark, 0.125, height + 1.998, 0.866, 0.288, 0.069, 0.047, 0)
      disc(h, wood, 0, height + 4.4, 0, 0.04, 1)
      box(h, pink, 0.36, height + 4.622, 0, 0.72, 0.414, 0.051, 0.02)
    }
  }
  for (let i = 0; i < 7; i++)
    cottage(-13.25 + 4.27 * i, -10.45 - (i % 2) * 0.4, i, 0.035 * sin(i), i === 3)
  for (let i = 0; i < 4; i++) {
    cottage(-14.7, i * 4.34 - 6.22, 6 + i, PI / 2)
    cottage(14.8, i * 4.34 - 6.22, 3 + i, -PI / 2)
  }
  function tree(x: number, z: number, s: number, i: number) {
    const g = group(earth, x, 0, z)
    g.scale.setScalar(s)
    disc(g, wood, 0, 0.811, 0, 0.129, 1.69, 0.186, 8)
    const color = party ? '#f587b8' : campus ? '#ef9438' : i % 2 ? '#60b353' : '#3da874'
    if (i % 3 === 1 || snow) {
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
      ball(g, color, 0, 1.98, 0, 0.952, 1.247, 0.964)
      ball(g, party ? '#ffafce' : '#8ccc4d', 0.464, 2.073, 0.226, 0.727, 0.83, 0.654)
      for (let k = -1; k < 2; k++)
        ball(
          g,
          i % 4 === 0 ? '#fb6550' : '#ffbb25',
          k * 0.5,
          1.95 + sin(k * 4) * 0.589,
          0.91 - Math.abs(k) * 0.11,
          0.123,
        )
    }
  }
  trees.forEach(([x, z], i) => tree(x, z, 0.86 + (i % 3) * 0.09, i))
  for (let i = 0; i < 14; i++) tree(-14 + i * 2.168, -8.66 - (i % 3), 0.76 + 0.23 * (i % 4), i)
  for (let i = 0; i < 14; i++) tree(-13 + i * 2, 11.7 + (i % 2), 1.12 + (i % 3) * 0.23, i)
  for (let k = 0; k < 17; k++) {
    const a = (k * 2 * PI) / 17
    ball(
      earth,
      k % 2 ? '#8bc981' : '#76b798',
      sin(a) * 23,
      -0.7,
      cos(a) * 23,
      6.4,
      5 + 2 * sin(k * 7),
      6.8,
    )
  }
  for (let i = 0; i < (low ? 12 : 23); i++) {
    const x = sin(i * 4.8) * 11.95,
      z = cos(i * 2.9) * 8
    if (Math.abs(x - 5.5) < 1.55 || Math.hypot(x, z) < 3) continue
    for (let k = 0; k < 3; k++) {
      ball(earth, '#42934c', x + k * 0.176, 0.079, z, 0.151, 0.114, 0.152)
      ball(earth, [white, pink, gold][k], x + k * 0.166, 0.177 + k * 0.03, z, 0.075)
    }
  }
  for (const [x, z] of [
    [-5.94, -3.96],
    [3.74, -5.85],
    [-10.95, 6.54],
    [7.39, 5.1],
    [-4.95, 3.22],
    [3.73, 3.03],
  ]) {
    disc(earth, '#374763', x, 1.145, z, 0.055, 2.35, 0.089, 10)
    disc(earth, '#374763', x, 2.293, z, 0.249, 0.148, 0.16, 6)
    box(earth, '#ffe084', x, 2.55, z, 0.3, 0.43, 0.3, 0.031)
    disc(earth, '#374763', x, 2.87, z, 0.063, 0.286, 0.316, 6)
    ball(earth, gold, x, 3.031, z, 0.072)
  }
  for (const side of [-1, 1]) {
    const x = side < 0 ? -10.5 : 7.6
    for (let i = 0; i < 10; i++) box(earth, white, x + i * 0.44, 0.368, 8.97, 0.28, 0.797, 0.114, 0.041)
    for (const y of [0.21, 0.55]) box(earth, stone, x + 1.97, y, 8.996, 4.26, 0.104, 0.154, 0)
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
  return { statue, ripples }
}

export function stall(
  scene: T.Scene,
  surface: T.MeshStandardMaterial,
  plot: number,
  color: string,
  occupied: boolean,
  withOffer: boolean,
) {
  const { group, box, ball, gift, bake, white, gold } = kit(surface, true)
  const { x, z } = plots[plot]
  const shop = group(scene, x, 0, z)
  const accent = occupied
    ? color
    : ['#d16655', '#517ac4', '#46a585', '#df8945', '#5588b3', '#a878c9', '#57a874', '#d6717c'][plot]
  box(shop, wood, 0, 0.449, 0, 2.016, 0.865, 1.02, 0.057)
  for (let n = -3; n <= 3; n++)
    box(shop, '#e6a362', n * 0.271, 0.456, 0.532, 0.242, 0.771, 0.039, 0.016)
  box(shop, '#ffe0a3', 0, 0.929, 0, 2.268, 0.158, 1.18, 0.042)
  for (const side of [-1, 1]) box(shop, bark, side * 0.962, 1.55, -0.376, 0.138, 2.92, 0.149, 0.021)
  for (let j = -3; j <= 3; j++) {
    const c = j % 2 ? accent : white
    box(shop, c, j * 0.357, 2.364, -0.034, 0.361, 0.173, 1.658, 0.021).rotation.x = 0.292
    box(shop, c, j * 0.357, 2.02, 0.764, 0.358, 0.312, 0.109, 0.047)
  }
  if (!occupied) {
    for (let j = -1; j <= 1; j++) {
      box(shop, wood, j * 0.61, 1.136, 0, 0.541, 0.258, 0.64, 0.025)
      for (let k = -1; k <= 1; k++)
        ball(
          shop,
          ['#f89336', '#7ec453', '#ef5764'][j + 1],
          j * 0.61 + k * 0.146,
          1.297,
          k * 0.153,
          0.145,
        )
    }
  }
  const parcel = group(scene, x, 1.028, z + 0.11)
  if (withOffer) gift(parcel, 0, 0, 0, 0.665, color, gold)
  bake(shop)
  bake(parcel)
  return { parcel, shop }
}
