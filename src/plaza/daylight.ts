import * as T from 'three'
import type { Quality, Theme } from './model'

// Linear radiance, from ground bounce at the bottom to blue sky overhead.
// Keep the direct solar disc out of the map so it can be shadowed separately.
function skyLight(direction: T.Vector3, ground: T.Color, horizon: T.Color, sun: T.Color) {
  const width = 128,
    height = 64
  const data = new Uint16Array(width * height * 4)
  const zenith = new T.Color(0.22, 0.37, 0.64)
  const radiance = new T.Color()
  const ray = new T.Vector3()
  for (let y = 0; y < height; y++) {
    const latitude = Math.PI * ((y + 0.5) / height - 0.5)
    const elevation = Math.sin(latitude)
    const radius = Math.cos(latitude)
    const base = horizon.clone()
    if (elevation < 0) base.lerp(ground, Math.min(1, -elevation * 8))
    else base.lerp(zenith, Math.sqrt(elevation))
    for (let x = 0; x < width; x++) {
      const longitude = Math.PI * 2 * ((x + 0.5) / width - 0.5)
      ray.set(radius * Math.cos(longitude), elevation, radius * Math.sin(longitude))
      const alignment = Math.max(0, ray.dot(direction))
      const haze = 0.42 * alignment ** 8 + 3.2 * alignment ** 64
      radiance.copy(sun).multiplyScalar(haze).add(base)
      const i = 4 * (y * width + x)
      data[i] = T.DataUtils.toHalfFloat(radiance.r)
      data[i + 1] = T.DataUtils.toHalfFloat(radiance.g)
      data[i + 2] = T.DataUtils.toHalfFloat(radiance.b)
      data[i + 3] = T.DataUtils.toHalfFloat(1)
    }
  }
  const sky = new T.DataTexture(data, width, height, T.RGBAFormat, T.HalfFloatType)
  sky.mapping = T.EquirectangularReflectionMapping
  sky.colorSpace = T.LinearSRGBColorSpace
  sky.minFilter = sky.magFilter = T.LinearFilter
  sky.wrapS = T.RepeatWrapping
  sky.needsUpdate = true
  return sky
}

export function daylight(renderer: T.WebGLRenderer, scene: T.Scene, theme: Theme, quality: Quality) {
  const high = quality === 'High',
    low = quality === 'Low',
    winter = theme === 'winter',
    party = theme === 'party'
  const horizon = new T.Color(party ? 0xffded3 : winter ? 0xdcecff : 0xc5dff0)
  const ground = new T.Color(winter ? 0xabbdd3 : 0x817e69)
  const fog = new T.Fog(horizon, 18, 45)
  scene.fog = fog
  scene.background = horizon
  renderer.toneMapping = T.NeutralToneMapping
  const direction = new T.Vector3(11, 12, 4).normalize()
  const sun = new T.DirectionalLight(winter ? 0xfff2e4 : party ? 0xffddbb : 0xffead0, 3.05)
  scene.add(sun, sun.target)
  const sky =
    !low && renderer.extensions.has('EXT_color_buffer_float')
      ? skyLight(direction, ground, horizon, sun.color)
      : null
  const fill = sky ? null : new T.HemisphereLight(horizon, ground, 1.55)
  if (fill) scene.add(fill)
  scene.environment = sky
  scene.environmentIntensity = 0.76

  renderer.shadowMap.enabled = sun.castShadow = !low
  renderer.shadowMap.type = T.PCFShadowMap
  const shadow = sun.shadow
  const extent = 21
  const size = high ? 2048 : 1024
  shadow.mapSize.set(size, size)
  Object.assign(shadow.camera, {
    left: -extent,
    right: extent,
    top: extent,
    bottom: -extent,
    near: 0.5,
    far: 72,
  })
  shadow.camera.updateProjectionMatrix()
  shadow.radius = high ? 1.8 : 1.2
  shadow.bias = -0.00018
  shadow.normalBias = high ? 0.024 : 0.032

  // Snap in the light's own axes. Rounding world X/Z would still make edges
  // shimmer when the camera follows a walker diagonally across the town.
  const right = new T.Vector3(direction.z, 0, -direction.x).normalize()
  const up = new T.Vector3().crossVectors(direction, right)
  const texel = (2 * extent) / size
  function snap(distance: number) {
    return Math.round(distance / texel) * texel - distance
  }
  function follow(aim: T.Vector3, overhead: boolean) {
    const target = sun.target.position.copy(aim)
    target.addScaledVector(right, snap(aim.dot(right)))
    target.addScaledVector(up, snap(aim.dot(up)))
    sun.position.copy(target).addScaledVector(direction, 36)
    // Skip the overhead shadow pass without changing the shader variant.
    shadow.autoUpdate = !overhead || !shadow.map
    shadow.intensity = overhead ? 0 : 0.98
  }
  return {
    fog,
    follow,
    dispose() {
      scene.remove(sun, sun.target)
      fill?.removeFromParent()
      scene.fog = scene.background = null
      scene.environment = null
      sky?.dispose()
      sun.dispose()
    },
  }
}
