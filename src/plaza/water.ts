import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bridges } from './walk'

const canalY = -0.23
const basinY = 0.421
const impact = 1.1

// Periodic waves with integer frequencies meet at both edges of the tile.
function rippleNormals() {
  const size = 128
  const bytes = new Uint8Array(size * size * 4)
  const waves = Array.from({ length: 18 }, (_, index) => {
    const i = index + 1
    const a = Math.round(i * Math.cos(i * 2.4))
    const b = Math.round(i * Math.sin(i * 2.4))
    const slopes = Float32Array.from(
      { length: size },
      (_, k) => Math.cos((2 * Math.PI * k) / size + i * i) / i,
    )
    return { a, b, slopes }
  })
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let dx = 0,
        dy = 0
      for (const { a, b, slopes } of waves) {
        const slope = slopes[(a * x + b * y) & (size - 1)]
        dx += a * slope
        dy += b * slope
      }
      const scale = 127 / Math.hypot(dx, dy, 6)
      bytes.set([128 + dx * scale, 128 + dy * scale, 128 + 6 * scale, 255], (y * size + x) * 4)
    }
  }
  const map = new T.DataTexture(bytes, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

export function townWater(scene: T.Scene, snow: boolean, ducks: T.Group[]) {
  const normalMap = rippleNormals()
  const clock = { value: 0 }
  const water = new T.MeshStandardMaterial({
    name: 'Rippled water',
    normalMap,
    vertexColors: true,
    roughness: 0.16,
    transparent: true,
    depthWrite: false,
    envMapIntensity: 1.45,
  })
  // Keep the standard sun, shadows, environment reflections and fog. Cross two
  // samples of the same tile so crests change shape as they travel downstream.
  water.onBeforeCompile = (shader) => {
    shader.uniforms.waterTime = clock
    shader.uniforms.bridgeZ = { value: bridges }
    shader.fragmentShader =
      `uniform float waterTime; uniform float bridgeZ[${bridges.length}];\n` +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
        vec2 p = vNormalMapUv;
        vec2 waves = texture2D(normalMap, p * vec2(0.32, 0.49) + waterTime * vec2(0.027, 0.061)).rg - 0.5;
        waves += texture2D(normalMap, p * vec2(0.68, 0.52) + waterTime * vec2(-0.041, 0.016)).rg - 0.5;
        normal = normalize(tbn * vec3(waves * 0.64, 1.0));
        bool canal = p.x > 3.0;
        // Intersect the reflected view ray with the deck or statue silhouette.
        // This avoids rendering the town again for each water level.
        vec3 reflected = transformDirectionByInverseViewMatrix(reflect(-normalize(vViewPosition), normal), viewMatrix);
        vec2 ray = reflected.xz / max(0.28, reflected.y);
        vec2 world = vec2(p.x, -p.y);
        if (canal) {
          float deckZ = world.y + ray.y * 0.34;
          float distanceToDeck = 94.0;
          for (int i = 0; i < ${bridges.length}; i++) {
            distanceToDeck = min(distanceToDeck, abs(deckZ - bridgeZ[i]));
          }
          float wood = 1.0 - smoothstep(1.08, 1.29, distanceToDeck);
          float stone = smoothstep(1.05, 1.23, abs(world.x + ray.x * 0.21 - 5.5));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.23,0.22,0.14), stone * 0.54);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.065,0.048,0.035), wood * 0.72);
        } else {
          vec2 gift = abs(world + ray * 0.87);
          float box = 1.0 - smoothstep(0.44, 0.65, max(gift.x, gift.y));
          vec3 ribbon = mix(vec3(0.67,0.055,0.04), vec3(1.0,0.58,0.07), 1.0 - smoothstep(0.05,0.14,gift.x));
          diffuseColor.rgb = mix(diffuseColor.rgb, ribbon, box * 0.29);
        }
        float bank = canal ? 1.13 - abs(p.x - 5.5) : 1.30 - length(p);
        float froth = 1.0 - smoothstep(0.0, 0.10, bank + waves.x * 0.16);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.77,0.92,0.94), froth * 0.52);
        // Broken sky highlights also work on devices without an HDR environment.
        float glint = smoothstep(0.32, 0.56, waves.y + 0.38 * waves.x);
        totalEmissiveRadiance += vec3(0.8,0.93,1.0) * glint * 0.42;
      `,
      )
  }
  function surface(geometry: T.BufferGeometry, name: string, x: number, y: number) {
    const { position, uv } = geometry.attributes
    const colors = new T.Float32BufferAttribute(new Float32Array(position.count * 4), 4)
    const deep = new T.Color(snow ? '#216887' : '#12536e')
    const shallow = new T.Color(snow ? '#88c8d9' : '#69b7b1')
    const tint = new T.Color()
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i),
        v = position.getY(i)
      uv.setXY(i, u + x, v)
      const edge = x ? Math.min(1, (u / 1.14) ** 2) : 0.35 + 0.38 * Math.hypot(u, v)
      tint.copy(deep).lerp(shallow, edge)
      colors.setXYZW(i, tint.r, tint.g, tint.b, 0.92 - edge * 0.32)
    }
    geometry.setAttribute('color', colors)
    const mesh = new T.Mesh(geometry, water)
    mesh.name = name
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x, y, 0)
    mesh.receiveShadow = true
    mesh.renderOrder = 1
    scene.add(mesh)
  }
  surface(new T.PlaneGeometry(2.66, 94, 16), 'Canal water', 5.5, canalY)
  surface(new T.CircleGeometry(1.34, 48), 'Fountain water', 0, basinY)

  const spray = new T.MeshStandardMaterial({
    color: '#b5efff',
    transparent: true,
    opacity: 0.68,
    roughness: 0.1,
    normalMap,
    depthWrite: false,
    emissive: '#36545f',
  })
  spray.onBeforeCompile = (shader) => {
    shader.uniforms.waterTime = clock
    shader.fragmentShader =
      'uniform float waterTime;\n' +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
        vec2 flow = vec2(vNormalMapUv.x * 0.7 - waterTime * 0.54, vNormalMapUv.y * 0.11);
        vec2 streak = texture2D(normalMap, flow).rg - 0.5;
        normal = normalize(tbn * vec3(streak, 1.0));
        diffuseColor.a = clamp(0.60 + streak.x, 0.25, 0.95);
        totalEmissiveRadiance += 0.4 * smoothstep(0.05, 0.3, streak.y);
      `,
      )
  }
  const jets = []
  const contacts: T.Vector3[] = []
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    const radial = (r: number, y: number) => new T.Vector3(r * Math.sin(a), y, r * Math.cos(a))
    const end = radial(impact, basinY)
    contacts.push(end)
    const arc = new T.QuadraticBezierCurve3(radial(0.55, 0.99), radial(0.97, 1.43), end)
    jets.push(new T.TubeGeometry(arc, 18, 0.032, 6))
  }
  const streams = new T.Mesh(mergeGeometries(jets), spray)
  streams.name = 'Fountain streams'
  streams.renderOrder = 3
  scene.add(streams)
  jets.forEach((jet) => jet.dispose())

  for (const z of bridges)
    for (const side of [-1, 1])
      for (const x of [-0.86, 0.86]) contacts.push(new T.Vector3(5.5 + x, canalY, z + side * 1.19))

  // All the impact rings and duck wakes share one draw call. Local UVs
  // stretch into ovals behind the swimming ducks.
  const foam = new T.MeshBasicMaterial({
    color: '#e2fbff',
    transparent: true,
    depthWrite: false,
  })
  foam.onBeforeCompile = (shader) => {
    shader.uniforms.waterTime = clock
    shader.uniforms.ripples = { value: normalMap }
    shader.vertexShader =
      'varying vec2 patchUv;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\npatchUv = uv * 2.0 - 1.0;',
      )
    shader.fragmentShader =
      'varying vec2 patchUv; uniform sampler2D ripples; uniform float waterTime;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        float noise = texture2D(ripples, patchUv * 0.17 + vec2(0.0, waterTime * 0.13)).r;
        float radius = length(patchUv) + (noise - 0.5) * 0.12;
        float wave = fract(radius * 2.2 - waterTime * 0.88);
        float rings = 1.0 - smoothstep(0.0, 0.32, abs(wave - 0.5));
        float splash = 1.0 - smoothstep(0.08, 0.51, radius);
        diffuseColor.a = min(1.0, (0.62 * rings + splash) * (1.0 - smoothstep(0.25, 1.0, radius)) * (0.26 + noise));
      `,
      )
  }
  const patch = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  const rings = new T.InstancedMesh(patch, foam, contacts.length + ducks.length)
  rings.name = 'Water contact foam'
  rings.renderOrder = 2
  rings.frustumCulled = false
  scene.add(rings)
  const matrix = new T.Matrix4()
  contacts.forEach((point, i) => {
    const size = point.y === basinY ? 0.25 : 0.22
    rings.setMatrixAt(i, matrix.makeScale(size, 1, size).setPosition(point))
  })
  const scale = new T.Vector3()
  return {
    update(t: number) {
      clock.value = t
      ducks.forEach((duck, i) => {
        const { x, z } = duck.position
        const heading = duck.rotation.y
        const size = duck.scale.x
        matrix.makeRotationY(heading).scale(scale.set(0.52 * size, 1, 0.88 * size))
        matrix.setPosition(
          x - 0.16 * size * Math.sin(heading),
          canalY,
          z - 0.16 * size * Math.cos(heading),
        )
        rings.setMatrixAt(contacts.length + i, matrix)
      })
      rings.instanceMatrix.needsUpdate = true
    },
    dispose() {
      foam.dispose()
      normalMap.dispose()
      water.dispose()
      spray.dispose()
    },
  }
}
