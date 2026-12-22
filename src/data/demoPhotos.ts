import type { Listing } from './types'

// Re-uploading a sample through the camera roll recompresses the JPEG.
// Compare small previews only within a demo owner's category. Missing or
// unreadable photos are never evidence that two listings are duplicates.
type Preview = Uint8ClampedArray | null
export async function preview(src: string): Promise<Preview> {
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
export function samePhoto(a: Preview, b: Preview) {
  if (!a || !b || !a.length || a.length !== b.length) return false
  let difference = 0
  for (let i = 0; i < a.length; i++) difference += Math.abs(a[i] - b[i])
  return difference / a.length < 1.5
}

export async function markDemoCopies(listings: Listing[], cache: Map<string, Promise<Preview>>) {
  const groups = new Map<string, Listing[]>()
  for (const item of listings) {
    if (!item.photo || item.mystery || !['active', 'reserved'].includes(item.status)) continue
    const key = JSON.stringify([item.ownerId, item.category, item.status])
    const group = groups.get(key) ?? []
    group.push(item)
    groups.set(key, group)
  }
  await Promise.all(
    [...groups.values()].map(async (group) => {
      if (group.length < 2) return
      group.sort((a, b) => b.createdAt - a.createdAt)
      const images = await Promise.all(
        group.map((i) => {
          if (!cache.has(i.photo)) cache.set(i.photo, preview(i.photo))
          return cache.get(i.photo)!
        }),
      )
      group.forEach((item, i) => {
        const index = images.findIndex((im, j) => j < i && samePhoto(im, images[i]))
        if (index >= 0) item.demoCopyOf = group[index].demoCopyOf ?? group[index].id
      })
    }),
  )
}

export async function repeatedPhoto(file: Blob, others: Listing[]) {
  if (!others.length) return false
  const url = URL.createObjectURL(file)
  try {
    const [incoming, ...existing] = await Promise.all([
      preview(url),
      ...others.map((i) => preview(i.photo)),
    ])
    return existing.some((photo) => samePhoto(incoming, photo))
  } finally {
    URL.revokeObjectURL(url)
  }
}
