import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { colors, type Network, type Theme, type Quality } from './model'

const { sin, cos, PI } = Math,
  tau = 2 * PI
const palette = {
  plaza: ['#81dabb', '#36bba5', '#3ba47d', '#7dd266', '#f8fff4'],
  winter: ['#e9faff', '#74bcdb', '#237978', '#48ac94', '#fffafa'],
  campus: ['#afe487', '#48b993', '#3ca366', '#fca348', '#fff1d9'],
  party: ['#fcaed6', '#c876cf', '#9f6cec', '#ff7276', '#ffedde'],
}
type Point = [number, number, number]
type Parent = T.Object3D
export type Controls = {
  move: (angle: number, zoom: number) => void
  focus: (index: number) => void
  reset: () => void
  dispose: () => void
}
export type Playback = { start?: number; reduced: boolean; selected: number; offset: number }

// All meshes are local geometry. Bake static primitives into a single draw per animated group.
export function makeWorld(
  canvas: HTMLCanvasElement,
  labels: HTMLElement[],
  net: Network,
  theme: Theme,
  quality: Quality,
  play: Playback,
  cover = false,
): Controls {
  const high = quality === 'High',
    low = quality === 'Low'
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: !low,
    preserveDrawingBuffer: cover,
    powerPreference: high ? 'high-performance' : 'low-power',
  })
  renderer.setPixelRatio(cover ? 2 : Math.min(devicePixelRatio, low ? 1 : high ? 2 : 1.5))
  renderer.shadowMap.enabled = high
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-6, 6, 5, -5, 0.1, 80)
  scene.add(new T.HemisphereLight(0xfffaff, 0xc0b2ff, 1.98))
  const sun = new T.DirectionalLight(0xfff6e1, 2.1)
  sun.position.set(-5, 10, 6)
  sun.castShadow = high
  sun.shadow.mapSize.set(cover ? 2048 : 1024, cover ? 2048 : 1024)
  Object.assign(sun.shadow.camera, { left: -7, right: 7, bottom: -7, top: 7, near: 0.2, far: 28 })
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.018
  sun.shadow.radius = 3
  scene.add(sun)
  const rim = new T.DirectionalLight(0xfff5ff, 1.8)
  rim.position.set(4, 4, -6)
  scene.add(rim)
  const surface = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.69 })
  const white = '#fffaf2',
    dark = '#29213a',
    gold = '#ffbd22',
    pink = '#ff345b'
  const [grass, edge, leaf, tip, tile] = palette[theme]
  const dotCount = low ? 10 : 18
  function group(p: Parent, x = 0, y = 0, z = 0) {
    const g = new T.Group()
    g.position.set(x, y, z)
    p.add(g)
    return g
  }
  function shape(p: Parent, geometry: T.BufferGeometry, c: string, x: number, y: number, z: number) {
    const m = new T.Mesh(geometry, surface)
    m.position.set(x, y, z)
    m.userData.tint = c
    p.add(m)
    return m
  }
  function bake(g: T.Group) {
    g.updateWorldMatrix(true, true)
    const inverse = g.matrixWorld.clone().invert()
    const parts: T.BufferGeometry[] = []
    g.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      const geo: T.BufferGeometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry
      geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld))
      geo.deleteAttribute('uv')
      const col = new T.Color(o.userData.tint)
      const rgb = new Float32Array(geo.attributes.position.count * 3)
      for (let i = 0; i < rgb.length; i += 3) {
        rgb[i] = col.r
        rgb[i + 1] = col.g
        rgb[i + 2] = col.b
      }
      geo.setAttribute('color', new T.BufferAttribute(rgb, 3))
      parts.push(geo)
      if (geo !== o.geometry) o.geometry.dispose()
    })
    g.clear()
    if (!parts.length) return
    const m = new T.Mesh(mergeGeometries(parts), surface)
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
    parts.forEach((p) => p.dispose())
  }
  function disc(
    p: Parent,
    c: string,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    bottom = r,
    n = 32,
  ) {
    return shape(p, new T.CylinderGeometry(r, bottom, h, n), c, x, y, z)
  }
  function ball(p: Parent, c: string, x: number, y: number, z: number, r: number, h = r, d = r) {
    const m = shape(p, new T.SphereGeometry(1, dotCount, low ? 7 : 12), c, x, y, z)
    m.scale.set(r, h, d)
    return m
  }
  function box(
    p: Parent,
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.04,
  ) {
    return shape(p, new RoundedBoxGeometry(w, h, d, low ? 1 : 2, r), c, x, y, z)
  }
  function ring(p: Parent, c: string, x: number, y: number, z: number, r: number, t: number) {
    const m = shape(p, new T.TorusGeometry(r, t, 8, 48), c, x, y, z)
    m.rotation.x = PI / 2
    return m
  }
  function tube(p: Parent, c: string, curve: T.Curve<T.Vector3>, r: number) {
    return shape(p, new T.TubeGeometry(curve, low ? 20 : 36, r, 7), c, 0, 0, 0)
  }
  function gift(
    p: Parent,
    x: number,
    y: number,
    z: number,
    size: number,
    c: string,
    ribbon: string,
    smile = false,
  ) {
    const g = group(p, x, y, z)
    g.scale.setScalar(size)
    box(g, c, 0, 0.39, 0, 1, 0.78, 1, 0.09)
    box(g, c, 0, 0.82, 0, 1.09, 0.22, 1.09, 0.067)
    for (const i of [0, 1]) {
      const band = group(g)
      band.rotation.y = (i * PI) / 2
      box(band, ribbon, 0, 0.39, 0, 0.18, 0.79, 1.013, 0.035)
      box(band, ribbon, 0, 0.82, 0, 0.196, 0.23, 1.1, 0.035)
    }
    for (const side of [-1, 1]) {
      const points: Point[] = [
        [0, 0.96, 0],
        [0.2, 1.22, -0.02],
        [0.4, 1.23, 0],
        [0.38, 1.03, 0.02],
        [0, 0.96, 0],
      ]
      tube(
        g,
        ribbon,
        new T.CatmullRomCurve3(points.map(([a, b, d]) => new T.Vector3(side * a, b, d))),
        0.065,
      )
      if (smile) {
        ball(g, dark, side * 0.26, 0.43, 0.511, 0.047, 0.07, 0.029)
        ball(g, '#ff98a0', side * 0.36, 0.31, 0.51, 0.07, 0.032, 0.018)
      }
    }
    ball(g, ribbon, 0, 1, 0, 0.126, 0.112, 0.12)
    if (smile)
      tube(
        g,
        dark,
        new T.QuadraticBezierCurve3(
          new T.Vector3(-0.079, 0.31, 0.525),
          new T.Vector3(0, 0.19, 0.525),
          new T.Vector3(0.079, 0.31, 0.525),
        ),
        0.019,
      )
    return g
  }
  function person(g: Parent, i: number, c: string) {
    const skin = ['#ffb282', '#9f563a', '#e38a58', '#ffc39a'][i % 4],
      hair = ['#542d35', '#261f33', '#322336', '#be5f2c'][i % 4]
    for (const s of [-1, 1]) {
      ball(g, '#3c376a', s * 0.123, 0.215, 0, 0.105, 0.18, 0.11)
      ball(g, white, s * 0.134, 0.089, 0.055, 0.132, 0.09, 0.17)
      ball(g, c, s * 0.267, 0.49, 0, 0.108, 0.18, 0.123).rotation.z = s * 0.4
      ball(g, skin, s * 0.31, 0.36, 0.04, 0.09)
    }
    ball(g, c, 0, 0.445, 0, 0.28, 0.31, 0.243)
    ball(g, hair, 0, 0.99, -0.05, 0.406, 0.4, 0.37)
    ball(g, skin, 0, 0.925, 0.05, 0.38, 0.36, 0.35)
    for (const s of [-1, 1]) {
      ball(g, skin, s * 0.366, 0.909, 0.034, 0.074)
      ball(g, dark, s * 0.139, 0.93, 0.376, 0.034, 0.05, 0.027)
      ball(g, '#fb827b', s * 0.218, 0.862, 0.322, 0.054, 0.027, 0.036)
    }
    tube(
      g,
      dark,
      new T.QuadraticBezierCurve3(
        new T.Vector3(-0.054, 0.83, 0.386),
        new T.Vector3(0, 0.772, 0.39),
        new T.Vector3(0.054, 0.83, 0.386),
      ),
      0.012,
    )
    if (i % 3 === 0) {
      ball(g, hair, 0, 1.425, -0.11, 0.2)
      ball(g, hair, -0.17, 1.195, 0.193, 0.22, 0.129, 0.179).rotation.z = 0.5
      ball(g, hair, 0.145, 1.235, 0.178, 0.235, 0.122, 0.155).rotation.z = -0.4
      ball(g, gold, 0.16, 1.344, 0.1, 0.065)
    } else if (i % 3 === 1) {
      for (let j = -2; j <= 2; j++) ball(g, hair, j * 0.138, 1.24 - Math.abs(j) * 0.042, 0.206, 0.158)
      for (const s of [-1, 1]) ball(g, gold, s * 0.401, 0.94, 0, 0.083, 0.14, 0.13)
      ring(g, gold, 0, 0.99, 0.008, 0.411, 0.039).rotation.x = 0
    } else {
      ball(g, c, 0, 1.177, -0.018, 0.43, 0.256, 0.405)
      ball(g, c, 0.05, 1.141, 0.304, 0.418, 0.051, 0.23)
      ball(g, white, 0, 1.425, 0, 0.057)
    }
  }
  const base = group(scene)
  disc(base, edge, 0, -0.42, 0, 4.92, 0.56, 4.65, 80)
  disc(base, tile, 0, -0.226, 0, 4.96, 0.16, 4.94, 80)
  disc(base, grass, 0, -0.108, 0, 4.92, 0.214, 4.99, 80)
  ring(base, grass, 0, -0.097, 0, 4.9, 0.098)
  disc(base, tile, 0, 0, 0, 3.6, 0.046, 3.69, 72)
  ring(base, edge, 0, 0.02, 0, 3.47, 0.023)
  disc(base, grass, 0, 0.022, 0, 2.36, 0.028, 2.4, 64)
  disc(base, edge, 0, 0.103, 0, 1.31, 0.19, 1.34, 64)
  disc(base, white, 0, 0.22, 0, 1.33, 0.12, 1.33, 64)
  disc(base, '#7764ee', 0, 0.31, 0, 1.19, 0.115, 1.22, 64)
  ring(base, gold, 0, 0.37, 0, 1.03, 0.046)
  for (let i = 0; i < 20; i++) {
    const angle = (tau * i) / 20,
      x = sin(angle) * 4.32,
      z = cos(angle) * 4.32
    if (z < (cover ? 0.5 : 1.5) && i % 3 !== 0) {
      const tree = group(base, x, 0, z)
      tree.scale.setScalar((0.64 + (i % 5) * 0.14) * (cover ? 1.18 : 1))
      disc(tree, '#a06043', 0, 0.36, 0, 0.094, 0.72)
      if (i % 2 === 0 || theme === 'winter') {
        for (let j = 0; j < 3; j++) {
          disc(tree, j === 2 ? tip : leaf, 0, 0.78 + j * 0.39, 0, 0.08, 0.8, 0.56 - j * 0.079, 12)
          if (theme === 'winter')
            disc(tree, white, 0, 0.91 + j * 0.39, 0, 0.068, 0.59, 0.44 - j * 0.05, 12)
        }
      } else {
        ball(tree, leaf, 0, 1.16, 0, 0.54, 0.74, 0.54)
        ball(tree, tip, 0.26, 1.4, 0, 0.376, 0.47, 0.376)
      }
    } else if (i % 4 === 0) {
      const bush = group(base, x, 0, z)
      ball(bush, leaf, 0, 0.142, 0, 0.46, 0.34, 0.355)
      ball(bush, tip, 0.308, 0.107, 0.1, 0.33, 0.24, 0.282)
      for (let j = 0; j < 3; j++)
        ball(bush, [gold, white, pink][j], j * 0.2 - 0.16, 0.374 + sin(j * 4) * 0.048, 0.202, 0.069)
    } else {
      for (let j = 0; j < 3; j++)
        ball(
          base,
          j === 1 ? tip : leaf,
          x + 0.107 * j,
          0.105,
          z,
          0.057,
          j === 1 ? 0.213 : 0.15,
          0.069,
        ).rotation.z = 0.6 - j * 0.6
    }
  }
  if (theme === 'campus' || theme === 'winter') {
    const hut = group(base, 0, 0, -3.94)
    box(hut, theme === 'winter' ? '#ca4647' : '#ec8d60', 0, 0.7, 0, 2.4, 1.4, 1.22)
    box(hut, theme === 'winter' ? white : '#495c94', 0, 1.48, 0, 2.67, 0.24, 1.42)
    box(hut, '#373151', 0, 0.455, 0.62, 0.43, 0.94, 0.062)
    for (const s of [-1, 1])
      for (let k = 0; k < 2; k++) box(hut, gold, s * (0.54 + k * 0.42), 0.83, 0.62, 0.298, 0.44, 0.07)
    ball(hut, white, 0, 1.95, 0, 0.39, 0.39, 0.112)
    box(hut, dark, 0, 2, 0.132, 0.045, 0.226, 0.021)
    box(hut, dark, 0.079, 1.91, 0.132, 0.196, 0.048, 0.021)
  }
  for (const side of [-1, 1]) {
    const mast = group(base, side * 3.1, 0, -2.78)
    disc(mast, white, 0, 1.2, 0, 0.052, 2.4)
    ball(mast, gold, 0, 2.45, 0, 0.114)
    if (theme === 'party') {
      for (let i = 0; i < 3; i++)
        ball(
          mast,
          [pink, gold, '#6f54da'][i],
          i * 0.39 - 0.4,
          2.68 + sin(i * 3.5) * 0.35,
          0,
          0.31,
          0.412,
          0.33,
        )
    } else box(mast, side === 1 ? pink : '#7357f0', side * 0.44, 2.064, 0, 0.8, 0.499, 0.068)
  }
  if (cover || theme === 'party') {
    for (let j = 0; j < 13; j++) {
      const t = j / 12
      const x = 6.2 * t - 3.1,
        y = 2.38 - 0.43 * sin(t * PI)
      if (j < 12)
        box(base, white, x + 0.26, y, -2.78, 0.553, 0.031, 0.033).rotation.z = -cos(t * PI) * 0.205
      if (j > 0 && j < 12)
        disc(base, [pink, gold, '#725ff4', white][j % 4], x, y - 0.16, -2.78, 0.198, 0.32, 0, 3)
    }
  }
  const buoy = group(scene, 0, 0.69, 0)
  gift(buoy, 0, 0, 0, cover ? 1.91 : 1.22, pink, gold, true).rotation.y = -0.34
  bake(buoy)
  const stands: T.Group[] = [],
    boxes: T.Group[] = [],
    spots: T.Vector3[] = [],
    anchors: T.Vector3[] = []
  const layout = cover
    ? [1.37, -1.29, 0.26]
    : net.people.map((_, i) =>
        net.people.length === 2 ? i * PI - PI / 2 : (i * tau) / net.people.length + 0.27,
      )
  layout.forEach((angle, i) => {
    const color = colors[i],
      x = sin(angle) * 3.016,
      z = cos(angle) * 3.016
    const scale = cover ? 1.23 : net.people.length > 6 ? 0.86 : 1
    disc(
      base,
      net.from[net.people[i]?.id] ? color : '#aba5c5',
      x,
      0.116,
      z,
      scale * 0.89,
      0.183,
      scale * 0.9,
    )
    disc(base, white, x, 0.246, z, scale * 0.88, 0.126, scale * 0.9)
    const stand = group(scene, x, 0.313, z)
    stand.scale.setScalar(scale)
    stand.rotation.y = -x * 0.17
    const offset = x > 0 ? 0.294 : -0.294
    const avatar = group(stand, offset, 0, -0.046)
    person(avatar, i, color)
    disc(stand, color, -offset * 1.31, 0.184, 0.15, 0.325, 0.368, 0.303)
    disc(stand, white, -offset * 1.31, 0.392, 0.15, 0.36, 0.086)
    stand.updateWorldMatrix(true, true)
    const pos = new T.Vector3(-offset * 1.31, 0.447, 0.15).applyMatrix4(stand.matrixWorld)
    spots.push(pos)
    anchors.push(new T.Vector3(x, 0.313 + scale * 1.64, z))
    const parcel = group(scene, pos.x, pos.y, pos.z)
    if (cover || net.people[i].gift) gift(parcel, 0, 0, 0, 0.516 * scale, color, i % 2 ? gold : white)
    bake(parcel)
    bake(stand)
    stands.push(stand)
    boxes.push(parcel)
  })
  const arcs: { i: number; curve: T.Curve<T.Vector3>; bead: T.Group }[] = []
  if (!cover)
    net.people.forEach(({ id }, i) => {
      const j = net.people.findIndex((p) => net.from[p.id] === id)
      if (j < 0) return
      const a = spots[i],
        b = spots[j]
      const mid = a.clone().lerp(b, 0.5)
      const right = b.clone().sub(a).normalize()
      mid.add(new T.Vector3(right.z, 0, -right.x).multiplyScalar(mid.length() < 1.4 ? 3.67 : 1.19))
      mid.y += 2.14
      const curve = new T.QuadraticBezierCurve3(a, mid, b)
      tube(base, colors[i], curve, 0.042)
      const pt = curve.getPoint(0.69)
      disc(base, colors[i], pt.x, pt.y, pt.z, 0, 0.38, 0.158).quaternion.setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        curve.getTangent(0.69),
      )
      const bead = group(scene)
      ball(bead, white, 0, 0, 0, 0.083)
      bake(bead)
      arcs.push({ i, curve, bead })
    })
  bake(base)
  const sparks = group(scene)
  for (let i = 0; i < (low ? 18 : 60); i++) {
    const r = 2.5 + sin(i * 358.8) * 2.15
    box(
      sparks,
      [gold, pink, white, '#4a46ec', '#06c49f'][i % 5],
      sin(i * 2) * r,
      cos(i * 7) * 1.5,
      cos(i * 2) * r,
      0.076,
      0.193,
      0.05,
    ).rotation.set(i * 2, i * 0.7, i * 3.4)
  }
  bake(sparks)
  const highlight = group(scene)
  ring(highlight, gold, 0, 0.316, 0, 0.938, 0.056)
  bake(highlight)
  let view = 0,
    zoom = 1,
    targetAngle = 0,
    targetZoom = 1,
    selected = -1
  const center = new T.Vector3(),
    target = new T.Vector3(),
    point = new T.Vector3()
  let w = 0,
    h = 0,
    visible = true,
    frame = 0,
    last = -Infinity,
    dirty = true
  function resize() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    if (w && h) renderer.setSize(w, h, false)
    dirty = true
  }
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)
  resize()
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
  })
  io.observe(canvas)
  const born = performance.now()
  function draw(now: number) {
    if (!cover) frame = requestAnimationFrame(draw)
    if (!w || !h || !visible || (document.hidden && !cover)) return
    const t = play.reduced ? 0 : (now - born) / 1000
    const progress = play.start === undefined ? -1 : (Date.now() + play.offset - play.start) / 3000
    const moving = progress >= 0 && progress <= 1
    const animating =
      Math.abs(view - targetAngle) + Math.abs(zoom - targetZoom) + center.distanceTo(target) > 0.001
    if (!dirty && now - last < (low ? 50 : high ? 16 : 32)) return
    if (play.reduced && !dirty && !animating && now - last < 250) return
    last = now
    dirty = false
    const ease = play.reduced ? 1 : 0.17
    view += (targetAngle - view) * ease
    zoom += (targetZoom - zoom) * ease
    center.lerp(target, ease)
    const aspect = w / h,
      half = cover ? 4.02 : Math.max(4.88, 5.86 / aspect) / zoom
    Object.assign(camera, { left: -half * aspect, right: half * aspect, top: half, bottom: -half })
    camera.updateProjectionMatrix()
    const aim = center.clone()
    aim.y += cover ? 0.54 : 0.72
    const tilt = cover ? 0.448 : 0.612
    camera.position
      .set(sin(view) * cos(tilt), sin(tilt), cos(view) * cos(tilt))
      .multiplyScalar(23)
      .add(aim)
    camera.lookAt(aim)
    camera.updateMatrixWorld()
    buoy.position.y = (cover ? 0.79 : 0.66) + sin(t * 1.7) * 0.076
    buoy.rotation.y = view + sin(t * 0.8) * 0.144
    sun.intensity = 2.12 + sin(t * 0.51) * 0.117
    const focus = stands[play.selected]
    highlight.visible = !!focus
    if (focus) highlight.position.set(focus.position.x, 0, focus.position.z)
    stands.forEach((stand, i) => {
      const delay = play.reduced ? 1 : Math.min(Math.max(0, (t - i * 0.04) * 3.9), 1)
      stand.position.y = 0.313 - (1 - delay) ** 3
      boxes[i].position.copy(spots[i])
      boxes[i].rotation.y = sin(t * 1.22 + i) * 0.35
      const label = labels[i]
      if (!label) return
      point.copy(anchors[i]).project(camera)
      label.style.transform =
        'translate(-50%,-100%) translate(' +
        ((point.x + 1) * w) / 2 +
        'px,' +
        ((1 - point.y) * h) / 2 +
        'px)'
      label.style.zIndex = String(10 + Math.round(-point.z * 8))
    })
    arcs.forEach(({ i, curve, bead }) => {
      bead.position.copy(curve.getPoint((t * 0.42 + i * 0.15) % 1))
      if (progress >= 0) {
        const p = play.reduced ? (progress >= 1 ? 1 : 0) : Math.min(1, progress)
        boxes[i].position.copy(curve.getPoint(p * p * (3 - 2 * p)))
        if (moving && !play.reduced) boxes[i].rotation.y += p * tau
      }
    })
    sparks.visible = !play.reduced && progress >= 1 && progress < 2.36
    sparks.rotation.y = t * 0.64
    sparks.position.y = 4.55 - (progress - 1) * 3.58
    renderer.render(scene, camera)
  }
  draw(born)
  return {
    move: (angle, scale) => {
      targetAngle += angle
      targetZoom = T.MathUtils.clamp(targetZoom * scale, 0.71, 2.85)
      dirty = true
    },
    focus: (i) => {
      if (!stands[i]) return
      selected = i
      target.copy(stands[selected].position)
      target.y = 0
      targetZoom = 1.79
      targetAngle = Math.atan2(target.x, target.z) * 0.88
      dirty = true
    },
    reset: () => {
      target.set(0, 0, 0)
      targetZoom = 1
      targetAngle = 0
      dirty = true
    },
    dispose: () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      io.disconnect()
      scene.traverse((m) => {
        if (m instanceof T.Mesh) m.geometry.dispose()
      })
      sun.shadow.dispose()
      surface.dispose()
      renderer.dispose()
    },
  }
}
