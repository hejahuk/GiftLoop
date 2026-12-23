import * as T from 'three'
import { daylight } from './daylight'
import { townFinishes } from './finishes'
import { kit } from './kit'
import { buildTown, stall } from './town'
import { colors, plotColor, type Network, type Quality, type Stand, type Theme } from './model'
import {
  bounds,
  plots,
  bridgeHeight,
  Walker,
  spawn,
  standPoint,
  front,
  distance,
  type Pose,
} from './walk'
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

function character(scene: T.Scene, surface: T.MeshStandardMaterial, plot: number) {
  const { group, ball, person, bake } = kit(surface, true)
  const color = plotColor(plot)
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
  return { model, body, legs, arms }
}

// A single instanced soft contact shadow for all nearby walkers, including Low.
function footprints() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, 'rgba(34, 19, 12, 0.56)')
  fade.addColorStop(0.5, 'rgba(34, 19, 12, 0.36)')
  fade.addColorStop(1, 'rgba(34, 19, 12, 0)')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 64, 64)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const material = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  const root = new T.Group()
  const shade = new T.Mesh(new T.PlaneGeometry(1.02, 0.79), material)
  shade.rotation.x = -PI / 2
  root.add(shade)
  return {
    root,
    dispose() {
      map.dispose()
      material.dispose()
    },
  }
}

export function makeVillage(
  canvas: HTMLCanvasElement,
  network: Network,
  theme: Theme,
  quality: Quality,
  state: VillageState,
  cover = false,
) {
  const low = quality === 'Low',
    high = quality === 'High'
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: !low,
    alpha: false,
    preserveDrawingBuffer: cover,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(cover ? 2 : Math.min(devicePixelRatio, low ? 1 : high ? 1.5 : 1.2))
  const scene = new T.Scene()
  const lighting = daylight(renderer, scene, theme, quality)
  const { fog } = lighting
  const finishes = townFinishes(quality, theme)
  const surface = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.73 })
  const { statue, ripples, animate, occluders } = buildTown(scene, surface, theme, low, finishes)
  const { group, ball, box, disc, ring, tube, bake, shape } = kit(surface, true)

  // Reuse each style's geometry. Only submit matrices for objects in the camera's view.
  const batches = new Map<T.BufferGeometry, T.InstancedMesh>()
  function batch(root: T.Group, count = Math.ceil(plots.length / colors.length)) {
    root.removeFromParent()
    const parts: { source: T.Mesh; mesh: T.InstancedMesh }[] = []
    root.traverse((source) => {
      if (!(source instanceof T.Mesh)) return
      let mesh = batches.get(source.geometry)
      if (!mesh) {
        mesh = new T.InstancedMesh(source.geometry, source.material, count)
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
        mesh.frustumCulled = false
        mesh.castShadow = source.castShadow
        mesh.receiveShadow = source.receiveShadow
        batches.set(source.geometry, mesh)
        scene.add(mesh)
      }
      parts.push({ source, mesh })
    })
    function draw() {
      root.updateMatrixWorld()
      for (const { source, mesh } of parts) mesh.setMatrixAt(mesh.count++, source.matrixWorld)
    }
    return { root, draw }
  }
  const scenery = occluders.map((obj) => batch(obj, occluders.length))
  const contact = footprints()
  const feet = batch(contact.root, plots.length)
  const styles = colors.map((color, i) => {
    const { shop, parcel } = stall(scene, surface, i, color, true, true, finishes)
    const empty = stall(scene, surface, i, color, false, false, finishes)
    empty.parcel.removeFromParent()
    const figure = character(scene, surface, i)
    const walker = group(scene)
    box(walker, color, 0, 0.5, 0, 0.58, 0.6, 0.5, 0)
    shape(walker, new T.IcosahedronGeometry(0.42), '#573739', 0, 1, 0)
    for (const side of [-1, 1]) box(walker, '#3e3b62', side * 0.14, 0.14, 0, 0.19, 0.28, 0.25, 0)
    bake(walker)
    const present = group(scene)
    box(present, color, 0, 0.33, 0, 0.66, 0.66, 0.66, 0)
    box(present, '#ffbd22', 0, 0.33, 0, 0.16, 0.68, 0.68, 0)
    bake(present)
    return {
      ...figure,
      smallActor: batch(walker),
      smallGift: batch(present),
      actor: batch(figure.model),
      occupied: batch(shop),
      vacant: batch(empty.shop),
      gift: batch(parcel),
    }
  })
  const halo = group(scene)
  ring(halo, '#ffe346', 0, 0.027, 0, 0.582, 0.049)
  bake(halo)
  const bead = group(scene)
  ball(bead, '#fffdf8', 0, 0, 0, 0.143)
  bake(bead)
  const dot = batch(bead, plots.length)
  const counters = plots.map(({ x, z }) => new T.Vector3(x + 0.51, 1.008, z + 0.344))
  const links = group(scene)
  const arcs = new Map<number, T.QuadraticBezierCurve3>()
  const owners = new Map<number, Stand>()
  const host = canvas.parentElement!
  const poses = new Map<string, Pose & { travel: number }>()
  let visitor = 0
  let people = network.people
  let names: NodeListOf<HTMLElement>,
    tags: NodeListOf<HTMLElement>,
    pins: NodeListOf<HTMLElement>,
    markers: NodeListOf<HTMLElement>
  const routeBounds = new T.Box3()
  let routeKey = ''
  function update(next: Network) {
    people = next.people
    owners.clear()
    visitor = Math.max(
      0,
      people.findIndex((p) => p.id === state.self),
    )
    const ids = new Map(people.map((p) => [p.id, p]))
    for (const id of poses.keys())
      if (!ids.has(id)) {
        poses.delete(id)
        state.walker.others.delete(id)
      }
    for (const p of people) {
      owners.set(p.plot!, p)
      if (!poses.has(p.id)) poses.set(p.id, { ...spawn(p), travel: 0 })
    }
    names = host.querySelectorAll('.walker-name')
    tags = host.querySelectorAll('.booth-label')
    pins = host.querySelectorAll('.mini-pin')
    markers = host.querySelectorAll('.map-stand')
    const key = JSON.stringify(next.from)
    if (key === routeKey) return
    routeKey = key
    routeBounds.makeEmpty()
    arcs.clear()
    links.traverse((o) => {
      if (o instanceof T.Mesh) o.geometry.dispose()
    })
    links.clear()
    for (const [to, from] of Object.entries(next.from)) {
      const giver = ids.get(from),
        recipient = ids.get(to)
      if (!giver || !recipient) continue
      const a = counters[giver.plot!],
        b = counters[recipient.plot!]
      routeBounds.expandByPoint(a).expandByPoint(b)
      const center = a.clone().lerp(b, 0.5),
        v = b.clone().sub(a).normalize()
      center.x += v.z * 1.91
      center.z -= v.x * 1.91
      // Play a 1.54 s ballistic arc over the room's synchronized three-second transfer.
      center.y += (9.81 * 1.54 ** 2) / 4
      const curve = new T.QuadraticBezierCurve3(a, center, b)
      const color = plotColor(giver.plot!)
      tube(links, color, curve, 0.066)
      const tip = curve.getPoint(0.7)
      disc(links, color, tip.x, tip.y, tip.z, 0, 0.57, 0.246).quaternion.setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        curve.getTangent(0.7),
      )
      arcs.set(giver.plot!, curve)
    }
    bake(links)
  }
  update(network)
  const confetti = group(scene)
  for (let i = 0; i < 100; i++)
    box(
      confetti,
      plotColor(i),
      sin(i * 18) * 10,
      cos(i * 12) * 3,
      cos(i * 7) * 6,
      0.108,
      0.33,
      0.068,
      0,
    ).rotation.set(i, 2 * i, i * 0.78)
  bake(confetti)
  const camera = new T.PerspectiveCamera(41, 1, 0.25, 800)
  const target = new T.Vector3(),
    point = new T.Vector3(),
    position = new T.Vector3()
  const frustum = new T.Frustum(),
    projection = new T.Matrix4(),
    region = new T.Sphere()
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
    if (!width || !height) return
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
  function inView(x: number, z: number, radius: number) {
    region.center.set(x, radius, z)
    region.radius = radius
    return (
      frustum.intersectsSphere(region) &&
      region.center.distanceToSquared(camera.position) < (fog.far + radius) ** 2
    )
  }
  const labels: { x: number; y: number; w: number }[] = []
  function label(node: HTMLElement, x: number, y: number, z: number, enabled: boolean, marker = false) {
    if (!node) return
    let show = enabled
    if (show) {
      point.set(x, y, z)
      const d = point.distanceTo(camera.position)
      point.project(camera)
      show = Math.abs(point.z) < 1 && Math.abs(point.x) < 0.96 && Math.abs(point.y) < 0.96
      const left = Math.round(((point.x + 1) * width) / 2),
        top = Math.round(((1 - point.y) * height) / 2)
      if (show && !marker) {
        const w = Math.min(86, 21 + (node.textContent?.length || 0) * 3.9)
        show = !labels.some((l) => Math.abs(l.x - left) < l.w + w && Math.abs(l.y - top) < 34)
        if (show) labels.push({ x: left, y: top, w })
      }
      if (show) {
        node.style.transform = 'translate(-50%,-100%) translate(' + left + 'px,' + top + 'px)'
        node.style.zIndex = String(22 - Math.min(20, Math.floor(d)))
      }
    }
    if (node.hidden === show) node.hidden = !show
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
    const t = reduced ? 0 : now / 1000
    const moved = !cover && !transferring && walker.update(dt, yaw)
    if (moved !== walking || (moved && now - timer > 260)) {
      state.report({ ...walker.pose }, moved)
      timer = now
    }
    walking = moved
    const pos = walker.pose
    if (moved) state.focus = -1
    const close = people[state.focus] && standPoint(people[state.focus])
    const pull =
      (Math.max(0, 1 - Math.hypot(pos.x, pos.z) / 7) * Math.min(0.85, camera.aspect * 1.85)) / zoom
    target.set(close?.x ?? pos.x * (1 - pull), close ? 1.11 : 0.76, close?.z ?? pos.z * (1 - pull))
    let reach = (camera.aspect < 0.75 ? 18.4 : camera.aspect < 1.12 ? 16.4 : 14.5) / zoom
    let tilt = 0.685
    const sx = sin(yaw),
      cz = cos(yaw)
    if (overhead) {
      tilt = 1.35
      let { x, z } = bounds
      target.set(0, 0.43, 0)
      if (transferring && !routeBounds.isEmpty()) {
        routeBounds.getCenter(target)
        routeBounds.getSize(point)
        x = Math.max(5, point.x / 2 + 2)
        z = Math.max(5, point.z / 2 + 2)
      }
      const span = x * Math.abs(cz) + z * Math.abs(sx) + 2
      const depth = z * Math.abs(cz) + x * Math.abs(sx) + 2
      reach =
        Math.max(depth * sin(tilt), span / camera.aspect) / Math.tan((camera.fov * PI) / 360) +
        depth * cos(tilt) +
        3
    }
    if (cover) {
      target.set(-0.2, 0.7, -0.81)
      reach = 17.9
      tilt = 0.526
    }
    position
      .set(sx * cos(tilt), sin(tilt), cz * cos(tilt))
      .multiplyScalar(reach)
      .add(target)
    const ease = first || reduced ? 1 : 1 - Math.exp(-dt * 8)
    camera.position.lerp(position, ease)
    const aim = (camera.userData.aim ??= target.clone())
    aim.lerp(target, ease)
    camera.lookAt(aim)
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    const range = camera.position.distanceTo(aim)
    fog.near = range + (overhead ? 55 : 5)
    fog.far = range + (overhead ? 95 : low ? 18 : 27)
    const distant = range > 34
    lighting.follow(aim, overhead)
    function hidesPlayer(x: number, z: number, radius: number, limit: number, near = 0.18) {
      if (overhead || cover) return false
      const dx = x - pos.x,
        dz = z - pos.z
      const depth = dx * sx + dz * cz
      return depth > near && depth < limit && Math.abs(dx * cz - dz * sx) < radius
    }
    for (const mesh of batches.values()) mesh.count = 0
    animate(t)
    for (const obj of scenery) {
      const { x, z } = obj.root.position
      if (inView(x, z, 4.5) && !hidesPlayer(x, z, obj.root.userData.radius ?? 1.95, 5, -0.42))
        obj.draw()
    }
    statue.rotation.y = 0.27 * sin(t * 0.96)
    statue.position.y = 1.19 + 0.056 * sin(1.96 * t)
    ripples.position.z = t % 1.65
    links.visible = overhead
    const s = progress < 0 ? 0 : reduced ? (progress >= 1 ? 1 : 0) : Math.min(1, progress)
    plots.forEach(({ x, z }, i) => {
      const owner = owners.get(i)
      const style = styles[i % styles.length]
      const visible = inView(x, z, 2) && !hidesPlayer(x, z, 1.31, 3.1)
      if (visible) {
        const shop = owner ? style.occupied : style.vacant
        shop.root.position.set(x, 0, z)
        shop.draw()
      }
      if (!owner?.gift) return
      const curve = arcs.get(i)
      const parcel = distant ? style.smallGift : style.gift
      if (curve && overhead) {
        curve.getPoint((t * 0.32 + i * 0.17) % 1, bead.position)
        dot.draw()
      }
      if (curve && s > 0) curve.getPoint(s, parcel.root.position)
      else if (visible) parcel.root.position.copy(counters[i])
      else return
      parcel.root.rotation.y = 2 * PI * s
      parcel.draw()
    })
    confetti.visible = !reduced && progress >= 1 && progress < 2.43
    confetti.position.set(target.x, 7.5 - (progress - 1) * 5.6, target.z)
    confetti.rotation.y = t * 0.84
    labels.length = 0
    for (let n = 0; n < people.length; n++) {
      const i = (visitor + n) % people.length
      const person = people[i],
        mine = person.id === state.self,
        stand = standPoint(person)
      const pose = poses.get(person.id)!
      const p = mine ? pos : walker.others.get(person.id)
      let stride = mine && moved
      if (p) {
        const blend = mine || reduced ? 1 : 1 - Math.exp(-dt * 7.5)
        const remaining = distance(pose, p)
        stride ||= !mine && remaining > 0.07
        pose.travel += remaining * blend
        pose.x += (p.x - pose.x) * blend
        pose.z += (p.z - pose.z) * blend
        const turn = p.heading - pose.heading
        pose.heading += Math.atan2(sin(turn), cos(turn)) * (reduced ? 1 : Math.min(1, dt * 16))
      }
      const { x, z } = pose
      const y = bridgeHeight(x, z)
      const visible = inView(x, z, 1.1)
      const style = styles[(person.plot ?? i) % styles.length]
      if (mine) halo.position.set(x, y, z)
      if (visible && distant) {
        style.smallActor.root.position.set(x, y, z)
        style.smallActor.root.rotation.y = pose.heading
        style.smallActor.draw()
      } else if (visible) {
        const { model, body, legs, arms, actor } = style
        model.position.set(x, y, z)
        body.rotation.y = pose.heading
        const step = stride && !reduced ? sin((pose.travel * PI) / 1.2) : 0
        body.position.y = Math.abs(step) * 0.038
        body.scale.setScalar(person.online === false ? 0.8 : 1)
        for (let j = 0; j < 2; j++) {
          legs[j].rotation.x = step * (j ? 1 : -1) * 0.68
          arms[j].rotation.x = step * (j ? -1 : 1) * 0.53
        }
        actor.draw()
        feet.root.position.set(x, y + 0.015, z)
        feet.draw()
      }
      const pin = pins[i]
      if (pin && (pin.dataset.x !== x.toFixed(2) || pin.dataset.z !== z.toFixed(2))) {
        pin.style.left = 50 + (x * 50) / bounds.x + '%'
        pin.style.top = 50 + (z * 50) / bounds.z + '%'
        pin.dataset.x = x.toFixed(2)
        pin.dataset.z = z.toFixed(2)
      }
      label(names[i], x, y + 1.72, z, !overhead && visible && distance(pos, pose) < 11)
      label(
        tags[i],
        stand.x,
        2.87,
        stand.z,
        !!person.gift &&
          !overhead &&
          !hidesPlayer(stand.x, stand.z, 1.31, 3.1) &&
          (distance(pos, stand) < 9 || state.focus === i),
      )
      label(markers[i], stand.x, 2.8, stand.z, overhead, true)
    }
    for (const mesh of batches.values()) {
      mesh.visible = mesh.count > 0
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true
    }
    renderer.render(scene, camera)
    first = false
  }
  draw(performance.now())
  let disposed = false
  if (cover)
    void finishes.ready.then(() => {
      if (!disposed) renderer.render(scene, camera)
    })
  return {
    update,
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
          distance(hit, spot) < 1.41 || ray.ray.distanceToPoint(point.set(spot.x, 1.35, spot.z)) < 1.03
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
      disposed = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      onScreen.disconnect()
      scene.traverse((o) => {
        if (o instanceof T.InstancedMesh) o.dispose()
        if (o instanceof T.Mesh) o.geometry.dispose()
      })
      surface.dispose()
      contact.dispose()
      finishes.dispose()
      lighting.dispose()
      // A theme change can reuse this canvas. Clear unpack flags before the next renderer.
      renderer.resetState()
      renderer.dispose()
    },
  }
}
