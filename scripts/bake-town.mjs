// Optional offline bake for the Open World. Run with: node scripts/bake-town.mjs
// Chromium is used only as a WebP encoder. No downloads or build-time work in the app.
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'

const folder = new URL('../src/plaza/finishes/', import.meta.url)
mkdirSync(folder, { recursive: true })
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || (existsSync(chrome) ? chrome : undefined),
})
const page = await browser.newPage()
const { sin, cos, PI, min, max, abs, floor } = Math
const tau = PI * 2
const fract = (x) => x - floor(x)
const clamp = (x) => min(1, max(0, x))
const mix = (a, b, t) => a + (b - a) * t
const smooth = (x) => x * x * (3 - 2 * x)
const fade = (x, a, b) => smooth(clamp((x - a) / (b - a)))
const hash = (x, y) => fract(sin(x * 113.7 + y * 327.1 + 17) * 43758.5453)
// Periodic value noise. Every octave and the normal derivative wrap at tile boundaries.
function noise(u, v, w, h = w) {
  const x = fract(u) * w,
    y = fract(v) * h
  const i = floor(x),
    j = floor(y),
    a = (i + 1) % w,
    b = (j + 1) % h
  const t = smooth(fract(x))
  return mix(mix(hash(i, j), hash(a, j), t), mix(hash(i, b), hash(a, b), t), smooth(fract(y))) - 0.5
}

// Each recipe returns sRGB, relief in texels, and perceptual roughness.
function stone(u, v, n, grain) {
  const x = u + noise(u, v, 8) * 0.013 + n * 0.005
  const y = v + noise(u + 0.7, v, 6) * 0.013 + n * 0.004
  const row = floor(y * 14)
  const j = (row + 14) % 14
  const offset = 0.5 * (j % 2) + 0.28 * hash(1, j)
  const i = floor(x * 10 + offset + 0.5)
  const edge = (k) => k + 0.34 * (hash((k + 10) % 10, j) - 0.5)
  const point = x * 10 + offset + 0.5
  const a = point < edge(i) ? i - 1 : point >= edge(i + 1) ? i + 1 : i
  const t = x * 10 + offset + 0.5 - edge(a)
  const dx = min(t, edge(a + 1) - edge(a) - t) * 0.1
  const dy = (0.5 - abs(fract(y * 14) - 0.5)) / 14
  const d = min(dx, dy) - max(0, 0.009 - abs(dx - dy)) * 0.23 + grain * 0.002
  const seed = hash((a + 10) % 10, j)
  const bevel = fade(d, 0.001, 0.01 + 0.005 * seed)
  const warm = hash(j + 7, (a + 10) % 10) - 0.5
  const base = 168 + 56 * seed + 18 * noise(u, v, 5) + 28 * n
  const light = mix(108, base, fade(d, 0.001, 0.005)) + grain * 22
  const top = fade(d, 0, 0.008)
  return [
    light + top * (10 + warm * 18),
    light + top * 3,
    light - 6 - top * (10 + warm * 19),
    bevel * (2.1 + 0.5 * seed) + n * 0.46 + grain * 0.22,
    0.96 - top * (0.16 + seed * 0.13) + 0.12 * n,
  ]
}

function oak(u, v, n, grain) {
  // Long fibres run along U. Bend the growth rings around occasional knots.
  const x = sin(PI * (u - 0.31)),
    y = sin(PI * (v - 0.53))
  const r = Math.hypot(x * 0.55, y)
  const swirl = Math.exp(-28 * r * r)
  const s = v + 0.062 * noise(u, v, 2, 4) + 0.023 * noise(u, v, 3, 11) + 0.24 * y * swirl
  const ring = sin(tau * (s * 17 + 0.29 * noise(u, s, 2, 9)))
  const stripe = (0.5 + 0.5 * ring) ** 5
  const fibre = noise(u, s, 9, 115)
  const knot = swirl * (0.6 + 0.4 * cos(86 * r))
  const tone = 232 - 36 * stripe + 38 * fibre + 32 * noise(u, s, 3, 12) - 89 * knot + 14 * grain
  return [
    tone + 8,
    tone - 2 - 8 * stripe,
    tone - 11 - 13 * stripe,
    0.24 * fibre - 0.24 * stripe + 0.15 * n - 0.32 * knot,
    0.57 + 0.2 * stripe - 0.21 * fibre,
  ]
}

function canvas(u, v, n, grain) {
  const warp = cos(tau * (32 * u + 0.16 * n)),
    weft = cos(tau * (32 * v + 0.12 * n))
  const folds = 0.5 + 0.5 * cos(tau * (u + 0.015 * sin(v * tau)))
  const threads = (warp + weft) * 0.5
  const shade = 227 + threads * 17 + folds * 22 + grain * 12 + n * 13
  return [
    shade + 4,
    shade + 2,
    shade,
    0.29 * threads + 0.1 * grain + 1.4 * folds,
    0.89 - threads * 0.08,
  ]
}

function tiles(u, v, n, grain) {
  const row = floor(v * 8)
  const x = u * 8 + 0.5 * (row % 2)
  const dx = abs(fract(x) - 0.5) * 2
  const y = fract(v * 8)
  const seed = hash(floor(x) % 8, row)
  const lip = fade(y, 0.84, 0.98)
  const pitch = (1 - dx ** 8) * (1 - lip)
  const shade = 124 + 76 * pitch + 40 * seed + 20 * n + grain * 21 + 18 * y
  return [shade + 4, shade, shade - 3, 1.9 * pitch + 1.7 * y + n * 0.13, 0.84 - pitch * 0.13 + n * 0.12]
}

function meadow(u, v, n, grain) {
  const patch = noise(u, v, 5) * 0.65 + noise(u, v, 13) * 0.45 + n * 0.34
  const blade = noise(u + v / 3 + 0.33 * noise(u, v, 5) * 0.1, v, 288, 91)
  const sun = noise(u + 0.52, v, 7)
  const value = 63 * patch + 43 * blade + grain * 43
  return [
    128 + value + sun * 38,
    167 + value + sun * 9,
    83 + value * 0.67 - sun * 17,
    0.67 * blade + 0.38 * grain + n * 0.56,
    0.91 - 0.12 * patch - 0.11 * n,
  ]
}

async function bake(recipe, size) {
  const pixels = size * size
  const colour = new Uint8ClampedArray(pixels * 4)
  const normal = new Uint8ClampedArray(pixels * 4)
  const roughness = new Uint8ClampedArray(pixels * 4)
  const height = new Float32Array(pixels)
  for (let p = 0; p < pixels; p++) {
    const u = ((p % size) + 0.5) / size,
      v = (floor(p / size) + 0.5) / size
    const n = noise(u, v, 32) + noise(u, v, 64) * 0.54 + noise(u, v, 128) * 0.33
    const [r, g, b, h, k] = recipe(u, v, n, hash(p, 5) - 0.5)
    colour.set([r, g, b, 255], 4 * p)
    roughness.set([255 * k, 255 * k, 255 * k, 255], 4 * p)
    height[p] = h
  }
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)]
  for (let p = 0; p < pixels; p++) {
    const x = p % size,
      y = floor(p / size)
    const dx = at(x - 1, y) - at(x + 1, y),
      dy = at(x, y + 1) - at(x, y - 1)
    const s = 127.5 / Math.hypot(dx, dy, 2)
    normal.set([127.5 + dx * s, 127.5 + dy * s, 127.5 + 2 * s, 255], 4 * p)
  }
  for (const [channel, bytes, quality] of [
    ['color', colour, 0.88],
    ['normal', normal, 0.94],
    ['rough', roughness, 0.78],
  ]) {
    const encoded = await page.evaluate(
      ({ data, size, quality }) => {
        const c = document.createElement('canvas')
        c.width = c.height = size
        const ctx = c.getContext('2d')
        const rgba = Uint8ClampedArray.from(atob(data), (x) => x.charCodeAt(0))
        ctx.putImageData(new ImageData(rgba, size, size), 0, 0)
        return c.toDataURL('image/webp', quality).split(',')[1]
      },
      { data: Buffer.from(bytes).toString('base64'), size, quality },
    )
    writeFileSync(
      new URL(recipe.name + '-' + channel + '.webp', folder),
      Buffer.from(encoded, 'base64'),
    )
  }
}
try {
  for (const recipe of [stone, oak, canvas, meadow, tiles])
    await bake(recipe, recipe === stone || recipe === meadow ? 512 : 256)
} finally {
  await browser.close()
}
