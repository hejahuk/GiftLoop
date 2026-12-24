import * as T from 'three'
import { kit } from './kit'
import { grain, projectGround, type TownFinishes } from './finishes'
import { wildlife } from './wildlife'
import { townWater } from './water'
import { growTree } from './trees'
import type { Theme } from './model'
import {
  plots,
  bridges,
  bridgeHeight,
  trees,
  bounds,
  boulevard,
  districts,
  houses,
  lamps,
} from './walk'
const { PI, sin, cos } = Math
const stone = '#f9e6c1',
  wood = '#a45939',
  bark = '#824434',
  glass = '#355063'
const walls = ['#ffe4b7', '#f3b49a', '#e7edef', '#ffe5cf', '#e1ceb0', '#f8edca']
const roofs = ['#b54330', '#527688', '#38776c', '#834c52', '#d76a40', '#475775']
function townKit(surface: T.MeshStandardMaterial, finishes: TownFinishes) {
  const tools = kit(surface, true)
  function timber(...args: Parameters<typeof tools.box>) {
    const board = tools.box(...args)
    grain(board, finishes.wood)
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
  const { group, box, timber, disc, ball, shape, bake, gift, tube, white, pink, gold } = townKit(
    surface,
    finishes,
  )
  const snow = theme === 'winter',
    party = theme === 'party'
  const green = snow ? '#e1f4ff' : party ? '#fff3d7' : '#f0ddbc',
    turf = snow ? '#bedae7' : '#99ac89'
  const path = snow ? '#eff6ff' : '#f5f3ef'
  const earth = group(scene)
  const occluders: T.Group[] = []
  const sails: T.Group[] = []
  for (const { x, z } of plots) finishes.shade(x, z, 1.75, 1.04)
  // The translucent shallows need a bed below the water line.
  box(earth, '#335a60', 5.5, -0.69, 0, 3.4, 0.1, 94, 0)
  for (const side of [-1, 1]) {
    const breadth = side < 0 ? 52 : 42,
      edge = 5.5 + side * 1.32
    box(earth, green, edge + (side * breadth) / 2, -0.56, 0, breadth, 1, 94, 0).material = finishes.lawn
    for (let k = -46; k <= 46; k++)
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
    const nearPlaza = Math.abs(z) < 9
    if (nearPlaza)
      lane(
        [
          [7.6, z],
          [10, z],
        ],
        1.77,
      )
    const crossing = group(earth, 5.5, 0, z)
    for (let j = -6; j <= 6; j++) {
      const x = j * 0.313
      timber(
        crossing,
        j % 2 ? '#b98660' : '#ca966d',
        x,
        bridgeHeight(5.5 + x, z) - 0.075,
        0,
        0.3,
        0.15,
        2.4,
        0,
      )
    }
    for (const side of [-1, 1]) {
      for (const x of [-1.72, -0.86, 0, 0.86, 1.72]) {
        const rise = bridgeHeight(5.5 + x, z)
        if (Math.abs(x) === 0.86)
          timber(crossing, '#503526', x, -0.21, side * 1.19, 0.154, 0.7, 0.154, 0)
        timber(crossing, wood, x, 0.25 + rise, side * 1.19, 0.118, 0.66, 0.118, 0)
        timber(crossing, bark, x, 0.6 + rise, side * 1.19, 0.155, 0.08, 0.155, 0)
        if (x === 1.72) continue
        const delta = bridgeHeight(5.5 + x + 0.86, z) - rise
        const y = rise + delta / 2
        const angle = Math.atan2(delta, 0.86)
        timber(
          crossing,
          '#936041',
          x + 0.43,
          y + 0.5,
          side * 1.19,
          0.87,
          0.108,
          0.116,
          nearPlaza ? 0.018 : 0,
        ).rotation.z = angle
        timber(crossing, '#694331', x + 0.43, y, side * 1.04, 0.87, 0.04, 0.21, 0).rotation.z = angle
      }
    }
  }
  finishes.shade(0, 0, 2.17)
  box(earth, path, 0, -0.065, -3.1, 4.6, 0.08, 1.8, 0).material = finishes.street
  disc(earth, path, 0, -0.043, 0, 3.19, 0.06, 3.19, 48).material = finishes.street
  disc(earth, '#968675', 0, 0.047, 0, 1.47, 0.12, 1.52, 48)
  disc(earth, '#c1b29d', 0, 0.2, 0, 1.422, 0.22, 1.44, 48)
  disc(earth, '#807460', 0, 0.316, 0, 1.45, 0.07, 1.43, 48)
  // A bevel catches the sun along each limestone coping block.
  const half = PI / 24 - 0.016
  const block = new T.Shape()
    .absarc(0, 0, 1.48, -half, half, false)
    .absarc(0, 0, 1.31, half, -half, true)
    .closePath()
  const caps = ['#ded2ba', '#c8bca7', '#d6cab6', '#e8dbc4', '#cebea4']
  const cap = new T.ExtrudeGeometry(block, {
    depth: 0.116,
    bevelSegments: 1,
    bevelThickness: 0.015,
    bevelSize: 0.014,
    curveSegments: 1,
  }).rotateX(-PI / 2)
  for (let i = 0; i < 24; i++) {
    shape(earth, cap.clone(), caps[i % caps.length], 0, 0.352, 0).rotation.y = (i * PI) / 12
  }
  disc(earth, '#387678', 0, 0.35, 0, 1.34, 0.02, 1.34, 48)
  disc(earth, '#988672', 0, 0.674, 0, 0.55, 0.51, 0.66)
  disc(earth, '#cfbda0', 0, 0.967, 0, 0.68, 0.15)
  const statue = group(scene, 0, 1.13, 0)
  gift(statue, 0, 0, 0, 1.18, '#ec4143', '#ffc342', true)
  bake(statue)
  const designs = new Map<number, T.Group>()
  const roofColors =
    theme === 'plaza' ? ['#cd704b', '#b96345', '#d47a50', '#b85d3c', '#d76a40', '#475775'] : roofs
  function cottage(x: number, z: number, index: number, yaw = 0, large = false) {
    const key = large ? 6 : index % 6
    let h = designs.get(key)?.clone()
    if (!h) {
      h = group(scene)
      const body = walls[index % walls.length],
        roof = snow ? white : roofColors[index % roofColors.length],
        height = large ? 4.18 : 2.62 + (index % 3) * 0.26,
        paint = roofs[(index + 2) % roofs.length]
      box(h, body, 0, height * 0.5, 0, 3.34, height, 2.78, 0)
      box(h, '#928679', 0, 0.18, 0, 3.44, 0.36, 2.89, 0)
      for (let j = -3; j <= 3; j++)
        box(h, j % 2 ? '#c1b5a3' : '#b3a48e', j * 0.49, 0.18, 1.45, 0.47, 0.32, 0.06, 0)
      timber(h, bark, 0, height - 0.14, 0, 3.52, 0.16, 2.9, 0)
      box(h, '#674336', 0, height - 0.23, 0, 3.4, 0.12, 2.89, 0)
      timber(h, bark, 0, 0.39, 0, 3.51, 0.095, 2.95, 0)
      const peak = shape(h, new T.CylinderGeometry(1.83, 1.83, 3.28, 3), body, 0, height - 0.596, 0)
      peak.rotation.set(0, 0, PI / 2)
      peak.rotateY(PI / 2)
      for (const side of [-1, 1]) {
        for (const z of [-1.36, 1.36])
          timber(h, bark, side * 1.63, height * 0.5, z, 0.155, height, 0.18, 0)
        for (const end of [-1, 1]) {
          timber(h, wood, side * 1.68, height - 0.61, end * 0.96, 0.1, 1.16, 0.1, 0).rotation.x =
            -end * 0.69
          timber(h, bark, side * 1.91, height + 0.45, end * 0.78, 0.12, 0.17, 2.15, 0).rotation.x =
            end * 0.633
        }
        box(h, glass, side * 1.68, 1.4, 0, 0.05, 1.05, 0.78, 0)
        for (const z of [-0.405, 0, 0.405]) box(h, white, side * 1.72, 1.4, z, 0.055, 1.12, 0.05, 0)
        for (const y of [0.86, 1.46, 1.94]) box(h, white, side * 1.72, y, 0, 0.06, 0.055, 0.86, 0)
        const slope = box(h, roof, 0, height + 0.469, side * 0.782, 3.84, 0.258, 2.029, 0)
        slope.rotation.x = side * 0.633
        slope.material = finishes.roof
        const uv = slope.geometry.attributes.uv
        for (let j = 0; j < uv.count; j++) uv.setX(j, uv.getX(j) * 1.75)
        if (side < 0) slope.rotateY(PI)
        timber(h, bark, 0, height - 0.124, side * 1.617, 3.936, 0.125, 0.145, 0)
        for (let j = -3; j <= 3; j++)
          timber(h, wood, j * 0.53, height - 0.2, side * 1.53, 0.08, 0.115, 0.38, 0)
        const px = side * 1.017
        box(h, white, px, 1.33, 1.425, 0.812, 1.024, 0.155, 0)
        box(h, glass, px, 1.33, 1.522, 0.685, 0.92, 0.06, 0)
        box(h, '#71959a', px, 1.56, 1.555, 0.68, 0.44, 0.015, 0)
        box(h, white, px, 1.33, 1.566, 0.069, 1, 0.06, 0)
        box(h, white, px, 1.33, 1.566, 0.772, 0.064, 0.06, 0)
        timber(h, paint, px + side * 0.486, 1.35, 1.47, 0.19, 1.03, 0.08, 0)
        timber(h, bark, px, 1.89, 1.48, 0.96, 0.09, 0.21, 0)
        timber(h, wood, px, 0.787, 1.575, 0.87, 0.208, 0.33, 0)
        timber(h, bark, px, 0.869, 1.575, 0.93, 0.055, 0.37, 0)
        for (let j = -2; j <= 2; j++) {
          const bx = px + j * 0.16
          shape(h, new T.IcosahedronGeometry(0.125), j % 2 ? '#396c42' : '#619554', bx, 0.95, 1.62)
          shape(
            h,
            new T.IcosahedronGeometry(0.064),
            snow ? white : j % 2 ? '#f06655' : gold,
            bx,
            1.038,
            1.69,
          )
        }
        if (large) {
          timber(h, bark, 0, 2.36, side * 1.41, 3.47, 0.15, 0.12, 0)
          for (let j = -2; j <= 2; j++)
            timber(h, bark, j * 0.55, 3.2, side * 1.41, 0.096, 1.58, 0.11, 0)
        }
      }
      disc(h, roof, 0, height + 1.145, 0, 0.119, 3.98, 0.119, 8).rotation.z = PI / 2
      if (!large) {
        const gable = new T.Shape().moveTo(-0.53, 0).lineTo(0, 0.47).lineTo(0.53, 0).closePath()
        for (const x of index % 2 ? [-0.86, 0.86] : [0]) {
          const dormer = group(h, x, height + 0.26, 1.31)
          box(dormer, body, 0, 0.31, -0.46, 1.06, 0.62, 0.92, 0)
          shape(
            dormer,
            new T.ExtrudeGeometry(gable, { depth: 0.92, bevelEnabled: false }),
            body,
            0,
            0.62,
            -0.92,
          )
          box(dormer, glass, 0, 0.365, 0.03, 0.59, 0.49, 0.08, 0)
          for (const side of [-1, 1]) {
            const cap = box(dormer, roof, side * 0.314, 0.87, -0.426, 0.899, 0.112, 1.21, 0)
            cap.material = finishes.roof
            const tile = cap.geometry.attributes.uv
            for (let j = 0; j < tile.count; j++)
              tile.setXY(j, tile.getY(j) * 0.55, side * tile.getX(j) * 0.45)
            cap.rotation.z = -side * 0.722
            timber(dormer, bark, side * 0.308, 0.801, 0.163, 0.866, 0.081, 0.074, 0).rotation.z =
              -side * 0.722
          }
          for (const u of [-0.316, 0, 0.316]) box(dormer, white, u, 0.36, 0.09, 0.047, 0.54, 0.045, 0)
          for (const y of [0.104, 0.62]) timber(dormer, bark, 0, y, 0.06, 0.84, 0.073, 0.16, 0)
        }
      }
      timber(h, wood, 0, 0.91, 1.425, 1, 1.97, 0.144, 0)
      timber(h, paint, 0, 0.884, 1.538, 0.806, 1.79, 0.15, 0)
      for (const x of [-0.163, 0.163]) box(h, glass, x, 1.379, 1.626, 0.266, 0.402, 0.035, 0)
      timber(h, bark, 0, 1.977, 1.538, 1.19, 0.125, 0.344, 0)
      shape(h, new T.IcosahedronGeometry(0.069), gold, 0.268, 0.814, 1.629)
      box(h, stone, 0, 0.098, 1.73, 1.28, 0.188, 0.6, 0)
      box(h, '#a6664e', -1.065, height + 0.69, -0.76, 0.451, 1.6, 0.478, 0)
      box(h, snow ? white : '#704537', -1.065, height + 1.48, -0.76, 0.626, 0.147, 0.639, 0)
      for (const x of [-1.19, -0.94]) {
        disc(h, '#b87350', x, height + 1.69, -0.76, 0.095, 0.29, 0.115, 8)
        disc(h, '#493431', x, height + 1.84, -0.76, 0.073, 0.016, 0.073, 8)
      }
      if (large) {
        box(h, body, 0, height + 1.34, 0, 1.66, 2.73, 1.49, 0)
        for (const y of [1.27, 2.69]) timber(h, bark, 0, height + y, 0, 1.89, 0.122, 1.69, 0)
        for (const x of [-0.77, 0.77]) timber(h, wood, x, height + 1.98, 0.75, 0.112, 1.4, 0.105, 0)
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
      for (const y of [0.15, 2.6, 4.29]) {
        const r = 1.71 - y * 0.132
        disc(mill, bark, 0, y, 0, r, 0.14, r + 0.02, 12)
      }
      for (let k = 0; k < 8; k++) {
        const frame = group(mill)
        frame.rotation.y = (k * PI) / 4
        box(frame, glass, 0, 2.1, 1.365, 0.36, 0.63, 0.12, 0)
        timber(frame, wood, 0, 1.75, 1.435, 0.48, 0.072, 0.194, 0)
      }
      disc(mill, snow ? white : roofs[i % 6], 0, 5.08, 0, 0.07, 1.69, 1.47, 12)
      timber(mill, bark, 0, 0.86, 1.57, 0.77, 1.75, 0.26, 0)
      ball(mill, gold, 0.236, 0.89, 1.712, 0.074)
      disc(mill, bark, 0, 3.7, 1.32, 0.126, 0.92, 0.138, 8).rotation.x = PI / 2
      bake(mill)
      const wheel = group(mill, 0, 3.7, 1.85)
      for (let j = 0; j < 4; j++) {
        const arm = group(wheel)
        arm.rotation.z = (j * PI) / 2
        timber(arm, wood, 0, 1.16, 0, 0.095, 2.35, 0.078, 0)
        timber(arm, bark, 0.5, 1.63, 0, 0.044, 1.42, 0.08, 0)
        for (let k = 0; k < 5; k++)
          timber(arm, wood, 0.27, 0.93 + k * 0.35, 0.035, 0.51, 0.041, 0.04, 0)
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
      growTree(g, finishes.foliage, theme, low, key)
      bake(g)
      const { position, uv } = (g.children[0] as T.Mesh).geometry.attributes
      for (let j = 0; j < position.count; j++) {
        uv.setXY(
          j,
          position.getX(j) + position.getZ(j) * 0.45,
          position.getY(j) - position.getZ(j) * 0.8,
        )
      }
      groves.set(key, g)
    } else scene.add(g)
    g.position.set(x, 0, z)
    g.rotation.y = i * 2.4 + x * 0.17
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
  const lamp = group(scene)
  disc(lamp, '#374763', 0, 1.145, 0, 0.055, 2.35, 0.089, 10)
  disc(lamp, '#374763', 0, 2.293, 0, 0.249, 0.148, 0.16, 6)
  box(lamp, '#ffe084', 0, 2.55, 0, 0.3, 0.43, 0.3, 0.031)
  disc(lamp, '#374763', 0, 2.87, 0, 0.063, 0.286, 0.316, 6)
  ball(lamp, gold, 0, 3.031, 0, 0.072)
  bake(lamp)
  lamp.removeFromParent()
  for (const [x, z] of lamps) {
    finishes.shade(x, z, 0.36)
    const post = lamp.clone()
    post.position.set(x, 0, z)
    post.userData.radius = 0.85
    scene.add(post)
    occluders.push(post)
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
      const flag = shape(
        earth,
        new T.CylinderGeometry(0.254, 0, 0.44, 3, 1, true),
        [pink, white, '#7661e8', gold][k % 4],
        x + a * 7.88,
        3.4 - a * (1 - a) * 2.2,
        z,
      )
      flag.material = finishes.cloth
      flag.scale.z = 0.16
    }
  }
  bake(earth)
  projectGround(earth, finishes)
  const ducks: T.Group[] = []
  const animals = wildlife(scene, surface, low, ducks)
  const water = townWater(scene, snow, ducks)
  // Only the free edges move. The top stays pinned to the cord or canopy rail.
  const wind = { value: 0 }
  finishes.cloth.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = wind
    shader.vertexShader =
      'uniform float windTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float phase = instanceMatrix[3].x + position.x * 2.0;
          float sway = max(0.0, 2.25 - position.y) * 0.19;
        #else
          float phase = position.x * 1.4;
          float sway = (1.0 - uv.y) * 0.095;
        #endif
        transformed.z += sway * sin(windTime * 1.8 + phase);
      `,
      )
  }
  function animate(t: number) {
    wind.value = t
    for (const wheel of sails) wheel.rotation.z = 0.62 + t * 0.48
    animals(t)
    water.update(t)
  }
  return { statue, water, animate, occluders }
}

// Gravity bows the sheet between its supports. Measure the weave along the curve.
function awning(width: number, hem: boolean) {
  const columns = hem ? 6 : 2
  const rows = hem ? 1 : 5
  const sheet = new T.PlaneGeometry(width, 1, columns, rows)
  const { position, uv } = sheet.attributes
  let length = 0
  for (let row = 0; row <= rows; row++) {
    const t = row / rows
    const z = hem ? 0.84 : -0.81 + 1.65 * t
    const y = 2.71 - 0.46 * t - 0.48 * t * (1 - t)
    if (row && !hem) length += Math.hypot(1.65 / rows, y - position.getY((row - 1) * (columns + 1)))
    for (let column = 0; column <= columns; column++) {
      const i = row * (columns + 1) + column
      const drop = t * (0.118 + 0.146 * sin((PI * column) / columns))
      position.setXYZ(i, position.getX(i), hem ? 2.25 - drop : y, z)
      uv.setY(i, -(hem ? drop : length) / width)
    }
  }
  sheet.computeVertexNormals()
  // Soft ridges at the stitched edges of each stripe, including on Low.
  const normal = sheet.attributes.normal
  for (let i = 0; i < normal.count; i++) normal.setX(i, (uv.getX(i) - 0.5) * 0.38)
  sheet.normalizeNormals()
  return sheet
}

export function stall(
  scene: T.Scene,
  surface: T.MeshStandardMaterial,
  plot: number,
  finishes: TownFinishes,
) {
  const { group, timber, shape, disc, bake, white } = townKit(surface, finishes)
  const { x, z } = plots[plot]
  const shop = group(scene, x, 0, z)
  const accent = [
    '#c64936',
    '#416da9',
    '#428e60',
    '#dc792e',
    '#5588b3',
    '#a878c9',
    '#57a874',
    '#d6717c',
  ][plot % 8]
  timber(shop, '#683c2d', 0, 0.449, 0, 2.016, 0.865, 1.02, 0)
  for (let n = -3; n <= 3; n++)
    timber(shop, n % 2 ? '#c28150' : '#ab6a43', n * 0.271, 0.456, 0.532, 0.252, 0.771, 0.039, 0)
  for (const y of [0.144, 0.793]) timber(shop, bark, 0, y, 0.569, 2.066, 0.1, 0.096, 0)
  timber(shop, '#593022', 0, 0.848, 0.605, 2.18, 0.055, 0.152, 0)
  for (let j = 0; j < 4; j++)
    timber(shop, j === 3 ? '#e6af74' : '#bd875a', 0, 0.94, j * 0.336 - 0.43, 2.296, 0.136, 0.329, 0)
  for (const side of [-1, 1]) {
    const x = side * 1.02
    timber(shop, bark, x, 1.27, -0.734, 0.117, 2.64, 0.123, 0)
    timber(shop, wood, x, 1.09, 0.69, 0.102, 2.23, 0.102, 0)
    timber(shop, wood, x, 2.278, 0.02, 0.076, 0.084, 1.615, 0).rotation.x = 0.28
    timber(shop, bark, x, 1.906, 0.405, 0.082, 0.756, 0.082, 0).rotation.x = -0.72
    timber(shop, bark, x, 0.146, 0.69, 0.16, 0.284, 0.16, 0)
    timber(shop, '#d49a60', side * 0.475, 0.466, 0.58, 0.086, 1.116, 0.045, 0).rotation.z = side * 1.04
  }
  timber(shop, wood, 0, 2.602, -0.762, 2.586, 0.089, 0.109, 0)
  timber(shop, bark, 0, 2.195, 0.748, 2.586, 0.104, 0.108, 0)
  const canopy = awning(0.357, false),
    fringe = awning(0.357, true)
  for (let j = -3; j <= 3; j++) {
    const c = j % 2 ? accent : white
    for (const cloth of [canopy, fringe])
      shape(shop, cloth, c, j * 0.357, 0, 0).material = finishes.cloth
  }
  const produce = [
    ['#ffad31', '#f68021'],
    ['#a6c643', '#7fa233'],
    ['#e54437', '#af2232'],
  ]
  // Bring the display forward so it clears the hem in the walking view.
  const front = 0.39
  for (const j of [-1, 0, 1]) {
    const x = j * 0.622
    const fruitColors = produce[(plot + j + 1) % 3]
    disc(shop, '#78452c', x, 1.012, front, 0.257, 0.009, 0.257, 10)
    disc(shop, '#bd8053', x, 1.131, front, 0.292, 0.238, 0.212, 10)
    for (const y of [1.103, 1.24]) {
      const r = y > 1.2 ? 0.306 : 0.262
      disc(shop, '#714129', x, y, front, r, 0.037, r, 10)
    }
    for (let k = 0; k < 7; k++) {
      const a = (k * PI) / 3,
        r = k === 6 ? 0 : 0.174
      const fruit = shape(
        shop,
        new T.IcosahedronGeometry(0.102),
        fruitColors[k % 2],
        x + cos(a) * r,
        k === 6 ? 1.418 : 1.293,
        front + sin(a) * r,
      )
      fruit.scale.y = k % 2 ? 1.12 : 0.93
    }
    shape(shop, new T.OctahedronGeometry(0.07), '#488344', x + 0.045, 1.523, front).scale.set(
      1,
      0.35,
      0.56,
    )
  }
  bake(shop)
  return shop
}
