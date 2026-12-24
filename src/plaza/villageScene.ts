import * as T from 'three'
import { makeAvatar } from './avatar'
import { attach, attachment, flight, grip, mapAttachment, reach as reachForGift } from './carry'
import { Motion } from './motion'
import { activeGesture, jumpHeight, perform, type Gesture } from './actions'
import { daylight } from './daylight'
import { townFinishes } from './finishes'
import { kit } from './kit'
import { buildTown, stall } from './town'
import { colors, plotColor, type Network, type Quality, type Theme } from './model'
import { bounds, plots, bridgeHeight, Walker, spawn, distance, type Pose } from './walk'
import type { Playback } from './scene'
const { sin, cos, PI } = Math

export type VillageState = Playback & {
  walker: Walker
  self: string
  map: boolean
  yaw: number
  zoom: number
  gesture?: Gesture
  report: (pose: Pose, walking: boolean) => void
  inspect: (index: number) => void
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
  const { group, ball, box, gift, ring, bake, shape } = kit(surface, true)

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
  const straps = group(scene)
  for (const side of [-1, 1]) {
    const strap = ring(straps, '#583832', side * 0.155, 0.04, -0.034, 0.216, 0.025)
    strap.rotation.set(0, PI / 2, 0)
    strap.scale.x = 1.12
  }
  bake(straps)
  const harness = batch(straps, plots.length)
  const styles = colors.map((color, i) => {
    const shop = stall(scene, surface, i, finishes)
    const parcel = group(scene)
    gift(parcel, 0, 0, 0, 0.43, color, '#ffca36')
    bake(parcel)
    const figure = makeAvatar(scene, surface, i)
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
      shop: batch(shop),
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
  const routes = new Map<string, { to: string; curve: T.QuadraticBezierCurve3 }>()
  const line = new T.LineBasicMaterial({ vertexColors: true })
  const segments = 24
  const path = new T.BufferGeometry()
  const vertices = plots.length * segments * 2
  const positions = new T.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(
    T.DynamicDrawUsage,
  )
  const tints = new T.BufferAttribute(new Float32Array(vertices * 3), 3)
  path.setAttribute('position', positions)
  path.setAttribute('color', tints)
  const lines = new T.LineSegments(path, line)
  lines.frustumCulled = false
  scene.add(lines)
  const host = canvas.parentElement!
  const poses = new Map<string, Pose & { motion: Motion; anchor: ReturnType<typeof attachment> }>()
  let visitor = 0
  let people = network.people
  let names: NodeListOf<HTMLElement>, pins: NodeListOf<HTMLElement>, markers: NodeListOf<HTMLElement>
  const routeBounds = new T.Box3()
  let from: Network['from'] = {}
  function update(next: Network) {
    people = next.people
    from = next.from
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
      if (!poses.has(p.id)) poses.set(p.id, { ...spawn(p), motion: new Motion(), anchor: attachment() })
    }
    names = host.querySelectorAll('.walker-name')
    pins = host.querySelectorAll('.mini-pin')
    markers = host.querySelectorAll('.map-stand')
    routes.clear()
    let index = 0
    for (const [to, id] of Object.entries(from)) {
      const giver = ids.get(id)
      if (!giver?.gift || !ids.has(to)) continue
      routes.set(id, { to, curve: new T.QuadraticBezierCurve3() })
    }
    for (const giver of people) {
      if (!routes.has(giver.id)) continue
      const color = new T.Color(plotColor(giver.plot!))
      for (let j = 0; j < segments * 2; j++) tints.setXYZ(index++, color.r, color.g, color.b)
    }
    tints.needsUpdate = true
    path.setDrawRange(0, index)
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
    const clock = Date.now()
    const progress = state.start === undefined ? -1 : (clock + state.offset - state.start) / 3000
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
    const sx = sin(yaw),
      cz = cos(yaw)
    // Frame the market behind the fountain, easing back to follow on the way out.
    const plaza = 1 - T.MathUtils.smoothstep(Math.hypot(pos.x, pos.z), 3.5, 6.35)
    const wide = T.MathUtils.smoothstep(camera.aspect, 0.5, 1.5)
    const pull = (plaza * Math.min(0.84, camera.aspect * 1.16)) / Math.max(1, zoom ** 1.5)
    const lead = 1.65 * (1 - T.MathUtils.smoothstep(pos.x * sx + pos.z * cz, 1, 4))
    target.set(pos.x, 0.84, pos.z).lerp(point.set(-sx * lead, 0.84, -cz * lead), pull)
    let reach =
      ((camera.aspect < 0.75 ? 18.4 : camera.aspect < 1.12 ? 16.4 : 14.5) + plaza * wide * 0.7) / zoom
    let tilt = 0.685 - plaza * wide * 0.085
    if (overhead) {
      routeBounds.makeEmpty()
      for (const id of routes.keys()) {
        const p = poses.get(id)!
        routeBounds.expandByPoint(point.set(p.x, 0.85, p.z))
      }
      tilt = transferring ? 0.94 : 1.35
      let { x, z } = bounds
      target.set(0, 0.43, 0)
      if (transferring && !routeBounds.isEmpty()) {
        routeBounds.getCenter(target)
        routeBounds.getSize(point)
        x = Math.max(1.5, point.x / 2 + 1.15)
        z = Math.max(2.2, point.z / 2 + 1.15)
        target.y = 1.35
      }
      const margin = transferring ? 0.55 : 2
      const span = x * Math.abs(cz) + z * Math.abs(sx) + margin
      const depth = z * Math.abs(cz) + x * Math.abs(sx) + margin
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
    // Park the birds clear of the gift's face when motion is disabled.
    animate(reduced ? 0.9 : t)
    for (const obj of scenery) {
      const { x, z } = obj.root.position
      if (inView(x, z, 4.5) && !hidesPlayer(x, z, obj.root.userData.radius ?? 1.95, 5, -0.42))
        obj.draw()
    }
    statue.rotation.y = 0.27 * sin(t * 0.96)
    statue.position.y = 1.19 + 0.056 * sin(1.96 * t)
    ripples.position.z = t % 1.65
    lines.visible = overhead
    const s = progress < 0 ? 0 : reduced ? (progress >= 1 ? 1 : 0) : Math.min(1, progress)
    plots.forEach(({ x, z }, i) => {
      if (!inView(x, z, 2) || hidesPlayer(x, z, 1.31, 3.1)) return
      if (
        transferring &&
        x > routeBounds.min.x - 1.4 &&
        x < routeBounds.max.x + 1.4 &&
        z > routeBounds.min.z - 1.2 &&
        z < routeBounds.max.z + 1.2
      )
        return
      const shop = styles[i % styles.length].shop
      shop.root.position.set(x, 0, z)
      shop.draw()
    })
    confetti.visible = !reduced && progress >= 1 && progress < 2.43
    confetti.position.set(target.x, 7.5 - (progress - 1) * 5.6, target.z)
    confetti.rotation.y = t * 0.84
    labels.length = 0
    for (let n = 0; n < people.length; n++) {
      const i = (visitor + n) % people.length
      const person = people[i],
        mine = person.id === state.self
      const pose = poses.get(person.id)!
      const p = mine ? pos : walker.others.get(person.id)
      let travel = 0
      let turn = 0
      if (p) {
        const blend = mine || reduced ? 1 : 1 - Math.exp(-dt * 7.5)
        travel = distance(pose, p) * blend
        pose.x += (p.x - pose.x) * blend
        pose.z += (p.z - pose.z) * blend
        const angle = p.heading - pose.heading
        turn = Math.atan2(sin(angle), cos(angle)) * (reduced ? 1 : 1 - Math.exp(-dt * 21))
        pose.heading += turn
      }
      pose.motion.update(dt, travel, turn)
      const { x, z } = pose
      const y = bridgeHeight(x, z)
      const action = transferring
        ? undefined
        : activeGesture(mine ? state.gesture : walker.others.get(person.id)?.playback, clock)
      const age = action ? clock - action.at : 0
      const height = action?.kind === 'jump' && !reduced ? jumpHeight(age / 1000) : 0
      const visible = inView(x, z, 1.1 + height)
      const style = styles[(person.plot ?? i) % styles.length]
      const route = routes.get(person.id)
      const hands = route ? grip(progress, reduced) : 0
      if (mine) halo.position.set(x, y, z)
      const simple = distant && !(route && transferring)
      if (visible && simple) {
        style.smallActor.root.position.set(x, y + height, z)
        style.smallActor.root.rotation.y = pose.heading
        style.smallActor.draw()
      } else if (visible) {
        const { model, body, actor } = style
        model.position.set(x, y + height, z)
        body.rotation.y = pose.heading
        body.scale.setScalar(person.online === false ? 0.8 : 1)
        pose.motion.apply(style, t + (person.plot ?? i) * 1.73, reduced)
        if (action) perform(style, action.kind, age, reduced)
        if (route && transferring) {
          const dest = poses.get(progress < 0.5 ? route.to : from[person.id])
          if (dest) {
            const angle = Math.atan2(dest.x - x, dest.z - z) - pose.heading
            body.rotation.y += Math.atan2(sin(angle), cos(angle)) * hands
          }
          if (hands) reachForGift(style, hands)
          if (progress > 1.33) perform(style, 'cheer', (progress - 1.33) * 5700, reduced)
        }
        actor.draw()
        if (person.gift) {
          attach(pose.anchor, style, hands)
          style.chest.matrixWorld.decompose(straps.position, straps.quaternion, straps.scale)
          harness.draw()
        }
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
      label(names[i], x, y + height + 1.91, z, !overhead && visible && distance(pos, pose) < 11)
      label(markers[i], x, 1.9, z, overhead && !transferring, true)
      if (person.gift && (!visible || simple)) mapAttachment(pose.anchor, pose)
    }
    let vertex = 0
    for (const person of people) {
      if (!person.gift) continue
      const pose = poses.get(person.id)!
      const route = routes.get(person.id)
      const style = styles[person.plot! % styles.length]
      const parcel = distant ? style.smallGift : style.gift
      const box = parcel.root
      const destination = route && poses.get(route.to)!
      const carrier = destination && s === 1 ? destination : pose
      if (!overhead && !inView(carrier.x, carrier.z, 2)) continue
      if (route && destination && overhead) {
        const curve = route.curve
        flight(curve, pose.anchor, destination.anchor)
        for (let j = 0; j <= segments; j++) {
          curve.getPoint(j / segments, point)
          if (j > 0) positions.setXYZ(vertex++, point.x, point.y, point.z)
          if (j < segments) positions.setXYZ(vertex++, point.x, point.y, point.z)
        }
        curve.getPoint((t * 0.32 + person.plot! * 0.17) % 1, bead.position)
        dot.draw()
      }
      if (route && destination && s > 0 && s < 1) {
        route.curve.getPoint(s, box.position)
        box.quaternion.slerpQuaternions(pose.anchor.rotation, destination.anchor.rotation, s)
        box.rotateY(2 * PI * s)
      } else {
        box.position.copy(carrier.anchor.position)
        box.quaternion.copy(carrier.anchor.rotation)
      }
      parcel.draw()
    }
    if (overhead) {
      positions.needsUpdate = true
      path.setDrawRange(0, vertex)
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
        const spot = poses.get(p.id)!
        return ray.ray.distanceToPoint(point.set(spot.x, 0.94, spot.z)) < 0.67
      })
      if (nearest !== -1) {
        state.inspect(nearest)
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
      path.dispose()
      line.dispose()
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
