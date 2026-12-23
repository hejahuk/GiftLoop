import { categories } from './categories'
import type { Listing } from './types'

async function preview(src: string): Promise<Uint8ClampedArray | null> {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  const timeout = setTimeout(() => img.removeAttribute('src'), 3000)
  try {
    img.src = src
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 24
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, 24, 24)
    return ctx.getImageData(0, 0, 24, 24).data
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}
const aliases: Record<string, string> = {
  'cell phone': 'Phone',
  bottle: 'Water bottle',
  cup: 'Mug',
  handbag: 'Bag',
  'potted plant': 'Plant',
  suitcase: 'Luggage',
  chair: 'Furniture',
  couch: 'Furniture',
  'dining table': 'Furniture',
  'sports ball': 'Sports gear',
  scissors: 'Stationery',
  bowl: 'Kitchenware',
  vase: 'Home decor',
}
export const categoryFor = (name: string) =>
  aliases[name] ?? categories.find((c) => c.toLowerCase() === name)
function colour(r: number, g: number, b: number) {
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b)
  if (hi < 54) return 'Black'
  if (hi - lo < 26) return lo > 210 ? 'White' : 'Grey'
  if (b === hi) return r > g ? 'Purple' : 'Blue'
  if (g === hi) return b > r * 1.25 ? 'Teal' : 'Green'
  return b > g
    ? 'Pink'
    : g > r * 0.76
      ? 'Yellow'
      : g > r * 0.48
        ? r < 165
          ? 'Brown'
          : 'Orange'
        : 'Red'
}
export async function inspect(file: Blob, items: Listing[]) {
  const image = await createImageBitmap(file)
  try {
    const { FilesetResolver, ObjectDetector } = await import('@mediapipe/tasks-vision')
    const detector = await ObjectDetector.createFromOptions(
      await FilesetResolver.forVisionTasks('/vision/wasm'),
      {
        baseOptions: { modelAssetPath: '/vision/objects.tflite', delegate: 'CPU' },
        scoreThreshold: 0.32,
        maxResults: 6,
        runningMode: 'IMAGE',
      },
    )
    const detections = (() => {
      try {
        return detector.detect(image).detections
      } finally {
        detector.close()
      }
    })()
    // Background surfaces often cover more pixels than the item on them.
    function priority(d: (typeof detections)[number]) {
      const box = d.boundingBox!
      const offset = Math.hypot(
        (box.originX + box.width / 2) / image.width - 0.5,
        (box.originY + box.height / 2) / image.height - 0.5,
      )
      return (
        d.categories[0].score *
        (1 - offset) *
        (d.categories[0].categoryName === 'dining table' ? 0.45 : 1)
      )
    }
    const objects = detections
      .filter((d) => d.boundingBox && d.categories[0]?.categoryName !== 'person')
      .sort((a, b) => priority(b) - priority(a))
    const rect = objects[0]?.boundingBox
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(
      image,
      rect?.originX ?? 0,
      rect?.originY ?? 0,
      rect?.width ?? image.width,
      rect?.height ?? image.height,
      0,
      0,
      128,
      128,
    )
    const pixels = ctx.getImageData(0, 0, 128, 128).data
    const counts: Record<string, number> = {}
    let edges = 0,
      light = 0
    const gray = (k: number) => (pixels[k] + pixels[k + 1] + pixels[k + 2]) / 3
    for (let y = 1; y < 127; y++)
      for (let x = 1; x < 127; x++) {
        const k = (x + y * 128) * 4
        light += gray(k)
        edges += (4 * gray(k) - gray(k - 4) - gray(k + 4) - gray(k - 512) - gray(k + 512)) ** 2
        if (x > 25 && x < 103 && y > 25 && y < 103) {
          const c = colour(pixels[k], pixels[k + 1], pixels[k + 2])
          counts[c] = (counts[c] ?? 0) + 1
        }
      }
    const shade = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0]
    const notes =
      light / 15876 < 45
        ? 'Low light. Try a brighter spot.'
        : edges / 15876 < 60
          ? 'Few sharp edges. Check for blur.'
          : ''
    const labels = objects.map((o) => o.categories[0].categoryName)
    const category = categoryFor(labels[0] ?? '')
    const matches = items
      .filter((i) => !i.mystery && i.status === 'active' && category && i.wants.includes(category))
      .map((i) => i.category)
    return { category, shade, notes, labels, suggestions: [...new Set(matches)].slice(0, 5) }
  } finally {
    image.close()
  }
}

export async function similar(file: Blob, items: Listing[]) {
  const url = URL.createObjectURL(file)
  try {
    const pic = await preview(url)
    if (!pic) throw Error('Unreadable image')
    const results: { id: string; diff: number }[] = []
    for (let start = 0; start < Math.min(96, items.length); start += 6) {
      await Promise.all(
        items.slice(start, start + 6).map(async (i) => {
          if (i.mystery) return
          const other = await preview(i.photo)
          if (other)
            results.push({
              id: i.id,
              diff: other.reduce((d, v, k) => d + Math.abs(v - pic[k]), 0) / other.length,
            })
        }),
      )
    }
    return results.sort((a, b) => a.diff - b.diff)
  } finally {
    URL.revokeObjectURL(url)
  }
}
