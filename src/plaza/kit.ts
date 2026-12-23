import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const PI = Math.PI
type Parent = T.Object3D
type Point = [number, number, number]
export function kit(surface: T.MeshStandardMaterial, low: boolean) {
  const white = '#fffaf2',
    dark = '#29213a',
    gold = '#ffbd22',
    pink = '#ff345b'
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
    // Keep one batch per finish. Untextured kits still produce a single mesh.
    const batches = new Map<T.Material, T.BufferGeometry[]>()
    g.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      const geo: T.BufferGeometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry
      geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld))
      if (o.material === surface) geo.deleteAttribute('uv')
      const col = new T.Color(o.userData.tint)
      const rgb = new Float32Array(geo.attributes.position.count * 3)
      for (let i = 0; i < rgb.length; i += 3) {
        rgb[i] = col.r
        rgb[i + 1] = col.g
        rgb[i + 2] = col.b
      }
      geo.setAttribute('color', new T.BufferAttribute(rgb, 3))
      const parts = batches.get(o.material) ?? []
      parts.push(geo)
      batches.set(o.material, parts)
      if (geo !== o.geometry) o.geometry.dispose()
    })
    g.clear()
    for (const [material, parts] of batches) {
      const m = new T.Mesh(mergeGeometries(parts), material)
      m.castShadow = true
      m.receiveShadow = true
      g.add(m)
      parts.forEach((p) => p.dispose())
    }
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
    return shape(
      p,
      r === 0 ? new T.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, low ? 1 : 2, r),
      c,
      x,
      y,
      z,
    )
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
  function person(g: Parent, i: number, c: string, walking = false) {
    const skin = ['#ffb282', '#9f563a', '#e38a58', '#ffc39a'][i % 4],
      hair = ['#542d35', '#261f33', '#322336', '#be5f2c'][i % 4]
    if (!walking)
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

  return { group, shape, bake, disc, ball, box, ring, tube, gift, person, white, dark, gold, pink }
}
