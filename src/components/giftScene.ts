import {
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  Path,
  PlaneGeometry,
  Scene,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// Kept in a separate dynamic chunk. A scene renders only during a short gesture.
export function makeGift(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
  if (!gl) return
  const renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  const size = Math.min(
    520,
    Math.max(256, Math.ceil(canvas.clientWidth * Math.min(2.5, devicePixelRatio || 1))),
  )
  renderer.setSize(size, size, false)
  const scene = new Scene()
  const camera = new OrthographicCamera(-1.95, 1.95, 1.95, -1.95, 0.1, 30)
  camera.position.set(3, 2.85, 8.8)
  camera.lookAt(0, 0.1, 0)
  const key = new DirectionalLight(0xfff0dd, 2.2)
  key.position.set(-3, 6, 4)
  const rim = new DirectionalLight(0xfff5df, 1.65)
  rim.position.set(3, 4, -4)
  scene.add(new HemisphereLight(0xfffbf7, 0xffdbd1, 1.68), key, rim)

  const toy = new Group()
  const lid = new Group()
  scene.add(toy)
  toy.add(lid)
  const clay = (color: string) => new MeshStandardMaterial({ color, roughness: 0.56 })
  const red = clay('#ee3f3b'),
    vermilion = clay('#ff4f42'),
    seam = clay('#a92829')
  const gold = clay('#ffbd36'),
    lightGold = clay('#ffcd50'),
    blush = clay('#ff9486')
  const ink = clay('#242133'),
    white = clay('#ffffff')
  const ball = new SphereGeometry(1, 20, 14)
  function dot(
    parent: Group,
    color: MeshStandardMaterial,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const m = new Mesh(ball, color)
    m.scale.set(w, h, d)
    m.position.set(x, y, z)
    parent.add(m)
    return m
  }
  function box(
    parent: Group,
    material: MeshStandardMaterial,
    w: number,
    h: number,
    d: number,
    r: number,
    y: number,
  ) {
    const m = new Mesh(new RoundedBoxGeometry(w, h, d, 3, r), material)
    m.position.y = y
    parent.add(m)
    return m
  }
  // The band wraps front-to-back over the lid and down both side panels.
  box(toy, red, 2.04, 1.42, 1.64, 0.18, -0.44)
  box(toy, gold, 2.06, 1.415, 0.37, 0.09, -0.44)
  box(toy, seam, 2.08, 0.11, 1.68, 0.055, 0.19)
  box(lid, vermilion, 2.22, 0.41, 1.84, 0.115, 0.425)
  box(lid, gold, 0.39, 0.433, 1.87, 0.062, 0.425)
  box(lid, gold, 2.245, 0.43, 0.38, 0.05, 0.425)

  const eyes: Group[] = []
  for (const side of [-1, 1]) {
    const eye = new Group()
    eye.position.set(0.46 * side, -0.37, 0.82)
    toy.add(eye)
    dot(eye, ink, 0, 0, 0, 0.105, 0.14, 0.047)
    dot(eye, white, -0.03, 0.056, 0.043, 0.026, 0.03, 0.014)
    eyes.push(eye)
    dot(toy, blush, 0.65 * side, -0.61, 0.815, 0.138, 0.069, 0.022)
  }
  const smile = new CatmullRomCurve3([
    new Vector3(-0.146, -0.548, 0.83),
    new Vector3(0, -0.65, 0.841),
    new Vector3(0.146, -0.548, 0.83),
  ])
  toy.add(new Mesh(new TubeGeometry(smile, 20, 0.029, 8, false), ink))
  for (const end of [0, 1]) {
    const p = smile.getPoint(end)
    dot(toy, ink, p.x, p.y, p.z, 0.029, 0.029, 0.029)
  }

  // Two hollow, bevelled loops with visible inner ribbon surfaces.
  const outline = new Shape()
  outline.moveTo(0.04, 0.02)
  outline.bezierCurveTo(0.22, 0.65, 0.82, 0.85, 0.88, 0.39)
  outline.bezierCurveTo(0.94, 0.06, 0.51, -0.015, 0.04, 0.02)
  const hole = new Path()
  hole.moveTo(0.2, 0.12)
  hole.bezierCurveTo(0.61, 0.13, 0.8, 0.23, 0.745, 0.4)
  hole.bezierCurveTo(0.68, 0.59, 0.39, 0.46, 0.2, 0.12)
  outline.holes.push(hole)
  const ribbon = new ExtrudeGeometry(outline, {
    depth: 0.21,
    bevelThickness: 0.037,
    bevelSize: 0.032,
    bevelSegments: 4,
    curveSegments: 22,
  })
  for (const side of [-1, 1]) {
    const wing = new Mesh(ribbon, lightGold)
    wing.position.set(0, 0.68, -0.11)
    wing.rotation.set(-0.09, 0.14 * side, side === 1 ? -0.045 : -0.08)
    wing.scale.x = side
    lid.add(wing)
  }
  box(lid, gold, 0.42, 0.36, 0.46, 0.13, 0.818)

  const star = new Shape()
  star.moveTo(0, 1)
  star.quadraticCurveTo(0.12, 0.11, 0.78, 0)
  star.quadraticCurveTo(0.12, -0.11, 0, -1)
  star.quadraticCurveTo(-0.12, -0.11, -0.78, 0)
  star.quadraticCurveTo(-0.12, 0.11, 0, 1)
  const sparkGeometry = new ExtrudeGeometry(star, {
    depth: 0.13,
    bevelSize: 0.05,
    bevelThickness: 0.04,
    bevelSegments: 2,
  })
  const sparks = [
    [-1.43, 0.48, 0.19],
    [1.29, 0.96, 0.14],
    [1.55, -0.1, 0.097],
  ].map(([x, y, scale]) => {
    const m = new Mesh(sparkGeometry, gold)
    m.position.set(x, y, 0.08)
    scene.add(m)
    return { m, y, scale }
  })

  // Soft contact shadow gets lighter as the gift hops.
  const surface = document.createElement('canvas')
  surface.width = surface.height = 96
  const ctx = surface.getContext('2d')!
  const gradient = ctx.createRadialGradient(48, 48, 2, 48, 48, 48)
  gradient.addColorStop(0, '#ffffff')
  gradient.addColorStop(0.44, '#ffffff9c')
  gradient.addColorStop(1, '#ffffff00')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 96, 96)
  const texture = new CanvasTexture(surface)
  const shadow = new Mesh(
    new PlaneGeometry(3.5, 2.7),
    new MeshBasicMaterial({
      color: new Color('#224736'),
      transparent: true,
      map: texture,
      depthWrite: false,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = -1.18
  scene.add(shadow)

  let frame = 0
  function draw(t: number) {
    const lift = Math.sin(Math.PI * t) ** 2
    const tilt = lift * Math.sin(2 * Math.PI * t)
    const squeeze = Math.exp(-(((t - 0.78) / 0.1) ** 2))
    toy.rotation.y = 0.075 + tilt * 0.77
    toy.rotation.z = tilt * 0.15
    toy.scale.y = 1 - 0.055 * squeeze
    toy.position.y = 0.14 * lift - 0.062 * squeeze
    lid.position.y = 0.23 * lift
    lid.rotation.z = -tilt * 0.18
    shadow.material.opacity = 0.26 - lift * 0.12
    eyes.forEach((eye) => (eye.scale.y = 1 - 0.92 * Math.exp(-(((t - 0.26) / 0.056) ** 2))))
    sparks.forEach(({ m, y, scale }, i) => {
      m.position.y = y + lift * 0.15
      m.scale.setScalar(scale * (1 + lift * (0.65 + 0.25 * Math.sin(8 * t + i))))
      m.rotation.z = 0.18 * (i - 1) + tilt * 0.7
    })
    renderer.render(scene, camera)
  }
  draw(0)
  function play() {
    if (frame || gl!.isContextLost()) return
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - start) / 830))
      draw(t)
      frame = t < 1 ? requestAnimationFrame(tick) : 0
    }
    frame = requestAnimationFrame(tick)
  }
  return {
    play,
    dispose() {
      cancelAnimationFrame(frame)
      const resources = new Set<{ dispose: () => void }>([texture])
      scene.traverse((obj) => {
        if (obj instanceof Mesh) {
          resources.add(obj.geometry)
          resources.add(obj.material)
        }
      })
      for (const resource of resources) resource.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
