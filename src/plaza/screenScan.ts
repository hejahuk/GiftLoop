import jsQR from 'jsqr'
import { marker, type Screens } from './screenMap'

// Mask one decoded marker at a time to locate several screens in a single local frame.
export function scanFrame(image: ImageData, seats: string[], previous: Screens) {
  const { width, height, data } = image
  const points: Screens = {}
  const scale = Math.max(width, height)
  // Finder patterns on different phones can be mistaken for a single QR.
  // Try the entire frame, then overlapping square windows for smaller markers.
  const tiles = [[0, 0, width, height]]
  for (const size of new Set([
    Math.min(width, height),
    Math.floor(scale * 0.46),
    Math.floor(scale * 0.29),
  ])) {
    if (size < 75 || size > Math.min(width, height)) continue
    const cols = Math.ceil((width - size) / (size * 0.55)),
      rows = Math.ceil((height - size) / (size * 0.55))
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        tiles.push([
          Math.round(((width - size) * i) / (cols || 1)),
          Math.round(((height - size) * j) / (rows || 1)),
          size,
          size,
        ])
      }
  }
  for (const [offsetX, offsetY, w, h] of tiles) {
    if (Object.keys(points).length >= seats.length) break
    const tile = new Uint8ClampedArray(w * h * 4)
    for (let j = 0; j < h; j++) {
      const first = ((offsetY + j) * width + offsetX) * 4
      tile.set(data.subarray(first, first + w * 4), j * w * 4)
    }
    const qr = jsQR(tile, w, h, { inversionAttempts: 'dontInvert' })
    if (!qr) continue
    const {
      topLeftCorner: a,
      topRightCorner: b,
      bottomLeftCorner: c,
      bottomRightCorner: d,
    } = qr.location
    const corners = [a, b, c, d]
    const xs = corners.map((p) => offsetX + p.x),
      ys = corners.map((p) => offsetY + p.y)
    const left = Math.max(0, Math.floor(Math.min(...xs)) - 2),
      top = Math.max(0, Math.floor(Math.min(...ys)) - 2)
    const right = Math.min(width, Math.ceil(Math.max(...xs)) + 2),
      bottom = Math.min(height, Math.ceil(Math.max(...ys)) + 2)
    for (let y = top; y < bottom; y++) data.fill(255, (y * width + left) * 4, (y * width + right) * 4)
    const id = seats.find((s) => marker(s) === qr.data)
    if (!id) continue
    const x = xs.reduce((a, b) => a + b, 0) / 4 / scale,
      y = ys.reduce((a, b) => a + b, 0) / 4 / scale
    const angle = Math.atan2(b.y - a.y, b.x - a.x)
    const prior = previous[id]
    points[id] = prior
      ? {
          x: x * 0.62 + prior.x * 0.38,
          y: y * 0.62 + prior.y * 0.38,
          angle: Math.atan2(sinMix(angle, prior.angle), cosMix(angle, prior.angle)),
        }
      : { x, y, angle }
  }
  return points
}
const sinMix = (a: number, b: number) => Math.sin(a) * 0.62 + Math.sin(b) * 0.38
const cosMix = (a: number, b: number) => Math.cos(a) * 0.62 + Math.cos(b) * 0.38
