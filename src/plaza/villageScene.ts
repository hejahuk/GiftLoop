import * as T from 'three'
import { kit } from './kit'
import { buildTown, stall } from './town'
import { colors, type Network, type Quality, type Theme } from './model'
import { plots, Walker, spawn, standPoint, front, distance, type Pose } from './walk'
import type { Playback } from './scene'
const { sin, cos, PI } = Math

export type VillageState = Playback & {
  walker: Walker
  self: string
  map: boolean
  yaw: number
  zoom: number
  focus: number
  report: (pose: Pose, walking: boolean) => void
  inspect: (index: number) => void
}
function character(
  scene: T.Scene,
  surface: T.MeshStandardMaterial,
  plot: number,
  low: boolean,
  me: boolean,
) {
  const { group, ball, ring, person, disc, bake } = kit(surface, low)
  const color = colors[plot]
  const model = group(scene),
    body = group(model)
  const head = group(body)
  person(head, plot, color, true)
  bake(head)
  const legs: T.Group[] = [],
    arms: T.Group[] = []
  for (const side of [-1, 1]) {
    const leg = group(body, side * 0.132, 0.343, 0)
    ball(leg, '#3e3b62', 0, -0.123, 0, 0.103, 0.192, 0.132)
    ball(leg, '#fffdf5', 0, -0.252, 0.044, 0.147, 0.095, 0.176)
    const arm = group(body, side * 0.246, 0.613, 0)
    ball(arm, color, side * 0.03, -0.114, 0, 0.105, 0.179, 0.119)
    ball(arm, '#ffae7d', side * 0.059, -0.266, 0.023, 0.087)
    bake(leg)
    legs.push(leg)
    bake(arm)
    arms.push(arm)
  }
  const base = group(model)
  if (me) ring(base, '#ffe346', 0, 0.027, 0, 0.582, 0.049)
  disc(base, me ? '#fbe9ab' : '#6e8e66', 0, 0.002, 0, 0.43, 0.018)
  bake(base)
  return { model, body, legs, arms }
}
export function makeVillage(
  canvas: HTMLCanvasElement,
  network: Network,
  theme: Theme,
  quality: Quality,
  state: VillageState,
  cover = false,
) {
  const { people, from } = network
  const low = quality === 'Low',
    high = quality === 'High'
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: !low,
    alpha: false,
    preserveDrawingBuffer: cover,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(cover ? 2 : Math.min(devicePixelRatio, low ? 1 : high ? 1.75 : 1.28))
  renderer.shadowMap.enabled = high
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene()
  scene.background = new T.Color(theme === 'party' ? '#ffe1e1' : '#b2e6ff')
  scene.fog = new T.Fog(scene.background, 18, 45)
  const sun = new T.DirectionalLight(0xffefd3, 2.22)
  sun.position.set(-8, 17, 9)
  sun.castShadow = high
  Object.assign(sun.shadow.camera, { left: -18, right: 18, bottom: -18, top: 18, near: 0.1, far: 53 })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00027
  sun.shadow.normalBias = 0.026
  scene.add(new T.HemisphereLight(0xfff9ff, 0xcab4ff, 1.96), sun)
  const rim = new T.DirectionalLight(0xfffaff, 1.05)
  rim.position.set(12, 6, -4)
  scene.add(rim)
  const surface = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.73 })
  const { statue, ripples } = buildTown(scene, surface, theme, low)
  const { group, ball, box, disc, tube, bake } = kit(surface, true)
  const shops = plots.map((_, i) => {
    const owner = people.find((p) => p.plot === i)
    return stall(scene, surface, i, colors[i], !!owner, !!owner?.gift)
  })
  const parcels = shops.map((s) => s.parcel)
  const avatars = people.map((p, i) => {
    const mine = p.id === state.self
    const figure = character(scene, surface, p.plot ?? i, low, mine)
    const init = mine ? state.walker.pose : (state.walker.others.get(p.id) ?? spawn(p))
    figure.model.position.set(init.x, 0, init.z)
    figure.body.rotation.y = init.heading
    return { ...figure, mine, seed: i, stand: standPoint(p), person: p }
  })
  const links = group(scene)
  const arcs: { curve: T.QuadraticBezierCurve3; parcel: T.Group; bead: T.Group }[] = []
  for (const p of people) {
    const recipient = people.find((q) => from[q.id] === p.id)
    if (!recipient) continue
    const parcel = parcels[p.plot!],
      arrival = parcels[recipient.plot!]
    const a = parcel.position.clone(),
      b = arrival.position.clone()
    const center = a.clone().lerp(b, 0.5),
      v = b.clone().sub(a).normalize()
    center.x += v.z * 1.91
    center.z -= v.x * 1.91
    center.y += 5.85
    const curve = new T.QuadraticBezierCurve3(a, center, b)
    const color = colors[p.plot!]
    tube(links, color, curve, 0.066)
    const tip = curve.getPoint(0.7)
    disc(links, color, tip.x, tip.y, tip.z, 0, 0.57, 0.246).quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      curve.getTangent(0.7),
    )
    const bead = group(scene)
    ball(bead, '#fffdf8', 0, 0, 0, 0.143)
    bake(bead)
    arcs.push({ curve, parcel, bead })
  }
  bake(links)
  const confetti = group(scene)
  for (let i = 0; i < 100; i++)
    box(
      confetti,
      colors[i % 8],
      sin(i * 18) * 10,
      cos(i * 12) * 3,
      cos(i * 7) * 6,
      0.108,
      0.33,
      0.068,
      0,
    ).rotation.set(i, 2 * i, i * 0.78)
  bake(confetti)
  const camera = new T.PerspectiveCamera(41, 1, 0.1, 105)
  const target = new T.Vector3(),
    point = new T.Vector3(),
    position = new T.Vector3()
  const host = canvas.parentElement!
  const names = Array.from(host.querySelectorAll<HTMLElement>('.walker-name'))
  const tags = Array.from(host.querySelectorAll<HTMLElement>('.booth-label'))
  const pins = Array.from(host.querySelectorAll<HTMLElement>('.mini-pin'))
  const markers = Array.from(host.querySelectorAll<HTMLElement>('.map-stand'))
  let width = 1,
    height = 1,
    frame = 0,
    visible = true,
    first = true,
    last = 0,
    timer = 0,
    walking = false
  function resize() {
    width = canvas.clientWidth || 1
    height = canvas.clientHeight || 1
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  const onScreen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
  })
  onScreen.observe(canvas)
  const ground = new T.Plane(new T.Vector3(0, 1, 0), 0)
  const ray = new T.Raycaster()
  function label(node: HTMLElement, x: number, y: number, z: number, max: number, enabled = true) {
    if (!node) return
    point.set(x, y, z)
    const d = point.distanceTo(camera.position)
    point.project(camera)
    const show =
      enabled &&
      point.z < 1 &&
      point.z > -1 &&
      Math.abs(point.x) < 0.94 &&
      Math.abs(point.y) < 0.93 &&
      d < max
    node.hidden = !show
    if (show) {
      node.style.transform =
        'translate(-50%,-100%) translate(' +
        Math.round(((point.x + 1) * width) / 2) +
        'px,' +
        Math.round(((1 - point.y) * height) / 2) +
        'px)'
      node.style.zIndex = String(22 - Math.min(20, Math.floor(d)))
    }
  }
  function draw(now: number) {
    if (!cover) frame = requestAnimationFrame(draw)
    if (!visible || document.hidden || (now - last < (low ? 45 : high ? 15 : 27) && !first)) return
    const dt = Math.min(0.064, (now - last) / 1000)
    last = now
    const { walker, reduced, yaw, zoom } = state
    const progress = state.start === undefined ? -1 : (Date.now() + state.offset - state.start) / 3000
    const transferring = state.start !== undefined && progress >= -2 && progress < 1.69
    const overhead = state.map || transferring
    if (scene.fog instanceof T.Fog) {
      scene.fog.near = overhead ? 54 : 18
      scene.fog.far = overhead ? 100 : 45
    }
    const t = reduced ? 0 : now / 1000
    const moved = !cover && !transferring && walker.update(dt, yaw)
    if (moved !== walking || (moved && now - timer > 260)) {
      state.report({ ...walker.pose }, moved)
      timer = now
    }
    walking = moved
    const pos = walker.pose
    if (moved) state.focus = -1
    // Follow the visitor at street level. Overview uses the same coordinates and controls.
    const close = avatars[state.focus]?.stand
    const follow = Math.min(
      1,
      Math.max(
        0.46,
        0.52 +
          (zoom - 1) * 0.94 +
          Math.max(0, Math.abs(pos.x) - 4) * 0.078 +
          Math.max(0, Math.abs(pos.z) - 3) * 0.12,
      ),
    )
    target.set(close?.x ?? pos.x * follow, close ? 1.11 : 0.76, close?.z ?? pos.z * follow)
    let reach = (camera.aspect < 1.12 ? 16.4 : 14.5) / zoom
    let tilt = 0.685
    if (overhead) {
      target.set(0, 0.43, 0.12)
      reach = Math.max(25.4, 33.4 / camera.aspect)
      tilt = 1.19
    }
    if (cover) {
      target.set(-0.2, 0.7, -0.81)
      reach = 17.9
      tilt = 0.526
    }
    position
      .set(sin(yaw) * cos(tilt), sin(tilt), cos(yaw) * cos(tilt))
      .multiplyScalar(reach)
      .add(target)
    const ease = first || reduced ? 1 : 1 - Math.exp(-dt * 8)
    camera.position.lerp(position, ease)
    const aim = (camera.userData.aim ??= target.clone())
    aim.lerp(target, ease)
    camera.lookAt(aim)
    camera.updateMatrixWorld()
    // Drop an awning out of the camera's way when it would hide the walker.
    for (const { shop } of shops) {
      const dx = shop.position.x - pos.x,
        dz = shop.position.z - pos.z
      const depth = dx * sin(yaw) + dz * cos(yaw)
      shop.visible =
        overhead ||
        cover ||
        depth <= 0.18 ||
        depth > 3.1 ||
        Math.abs(dx * cos(yaw) - dz * sin(yaw)) > 1.31
    }
    statue.rotation.y = 0.27 * sin(t * 0.96)
    statue.position.y = 1.19 + 0.056 * sin(1.96 * t)
    ripples.position.z = t % 1.65
    links.visible = overhead
    arcs.forEach(({ curve, bead, parcel }, i) => {
      bead.visible = overhead
      bead.position.copy(curve.getPoint((t * 0.32 + i * 0.17) % 1))
      const s = progress < 0 ? 0 : reduced ? (progress >= 1 ? 1 : 0) : Math.min(1, progress)
      parcel.position.copy(curve.getPoint(s * s * (3 - 2 * s)))
      parcel.rotation.y = 2 * PI * s
    })
    confetti.visible = !reduced && progress >= 1 && progress < 2.43
    confetti.position.y = 7.5 - (progress - 1) * 5.6
    confetti.rotation.y = t * 0.84
    avatars.forEach(({ model, body, legs, arms, person, mine, stand }, i) => {
      const p = mine ? pos : walker.others.get(person.id)
      let stride = mine && moved
      if (p) {
        const blend = mine || reduced ? 1 : 1 - Math.exp(-dt * 7.5)
        stride ||= !mine && distance(model.position, p) > 0.07
        model.position.x += (p.x - model.position.x) * blend
        model.position.z += (p.z - model.position.z) * blend
        const turn = p.heading - body.rotation.y
        body.rotation.y += Math.atan2(sin(turn), cos(turn)) * (reduced ? 1 : Math.min(1, dt * 16))
      }
      const { x, z } = model.position
      model.position.y = Math.abs(x - 5.5) < 1.94 ? 0.17 * Math.max(0, 1 - ((x - 5.5) / 1.94) ** 2) : 0
      const step = stride && !reduced ? sin(t * 14.4) : 0
      body.position.y = Math.abs(step) * 0.084
      body.scale.setScalar(person.online === false ? 0.8 : 1)
      for (const j of [0, 1]) {
        legs[j].rotation.x = step * (j ? 1 : -1) * 0.68
        arms[j].rotation.x = step * (j ? -1 : 1) * 0.53
      }
      const pin = pins[i]
      if (pin) {
        pin.style.left = ((x + 12) / 24) * 100 + '%'
        pin.style.top = ((z + 9) / 18) * 100 + '%'
        pin.dataset.x = x.toFixed(2)
        pin.dataset.z = z.toFixed(2)
      }
      label(names[i], x, model.position.y + 1.72, z, 21, !overhead)
      label(
        tags[i],
        stand.x,
        2.87,
        stand.z,
        19,
        !!person.gift && !overhead && (distance(pos, stand) < 9 || state.focus === i),
      )
      label(markers[i], stand.x, 2.8, stand.z, 100, overhead)
    })
    renderer.render(scene, camera)
    first = false
  }
  draw(performance.now())
  return {
    tap(x: number, y: number) {
      const rect = canvas.getBoundingClientRect()
      ray.setFromCamera(
        new T.Vector2(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2),
        camera,
      )
      const hit = ray.ray.intersectPlane(ground, new T.Vector3())
      if (!hit) return
      const nearest = people.findIndex((p) => {
        const spot = standPoint(p)
        return (
          distance(hit, spot) < 1.41 ||
          ray.ray.distanceToPoint(new T.Vector3(spot.x, 1.35, spot.z)) < 1.03
        )
      })
      state.focus = -1
      if (nearest !== -1) {
        state.inspect(nearest)
        state.walker.go(front(people[nearest]))
      } else state.walker.go(hit)
      state.map = false
    },
    dispose() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      onScreen.disconnect()
      scene.traverse((o) => {
        if (o instanceof T.Mesh) o.geometry.dispose()
      })
      surface.dispose()
      sun.shadow.dispose()
      renderer.dispose()
    },
  }
}
