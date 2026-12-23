import { AppError } from './errors'
import type { ItemDoc, Terms } from './types'

export const CATEGORIES = [
  'Backpack',
  'Bag',
  'Bicycle',
  'Blanket',
  'Blender',
  'Board game',
  'Book',
  'Camera',
  'Camera lens',
  'Camping gear',
  'Charger',
  'Clothing',
  'Coffee maker',
  'Coffee mug',
  'Desk',
  'Desk lamp',
  'E-reader',
  'Earbuds',
  'Fitness gear',
  'Furniture',
  'Game console',
  'Guitar',
  'Headphones',
  'Helmet',
  'Home decor',
  'Jacket',
  'Jewelry',
  'Keyboard',
  'Kitchenware',
  'Laptop',
  'Luggage',
  'Monitor',
  'Mouse',
  'Mug',
  'Musical instrument',
  'Notebook',
  'Outdoor gear',
  'Phone',
  'Phone case',
  'Plant',
  'Power bank',
  'Printer',
  'Projector',
  'Puzzle',
  'Record player',
  'Roller skates',
  'Scooter',
  'Shoes',
  'Skateboard',
  'Smartwatch',
  'Speaker',
  'Sports gear',
  'Stationery',
  'Sunglasses',
  'Tablet',
  'Tools',
  'Toy',
  'Travel bag',
  'Tripod',
  'TV',
  'Umbrella',
  'Video game',
  'Vinyl record',
  'Watch',
  'Water bottle',
  'Webcam',
  'Wireless mouse',
  'Yoga mat',
] as const

export const CATEGORY_SET = new Set<string>(CATEGORIES)

export const CONDITIONS = ['New', 'Like new', 'Excellent', 'Good', 'Fair'] as const
export const VALID_ITEM_CONDITIONS = new Set<string>([
  'New',
  'Like new',
  'Like New',
  'Excellent',
  'Good',
  'Fair',
])

export const VALUE_BANDS = ['Under S$10', 'S$10–24', 'S$25–49', 'S$50–99', 'S$100+'] as const
export const VALUE_BAND_SET = new Set<string>(VALUE_BANDS)

export const PLAZA_THEMES = new Set<string>(['plaza', 'winter', 'campus', 'party'])

export const ITEM_PHOTO_RE = /^[0-9a-zA-Z-]+\/items\/[0-9a-fA-F-]+\.jpg$/
export const MYSTERY_PHOTO_RE = /^[0-9a-zA-Z-]+\/mystery\/[0-9a-fA-F-]+\.jpg$/
export const PROFILE_PHOTO_RE = /^[0-9a-zA-Z-]+\/profiles\/[0-9a-fA-F-]+\.jpg$/
export const GENERAL_PHOTO_RE = /^[0-9a-zA-Z-]+\/(items|profiles|chats\/[0-9a-zA-Z_-]+)\/[0-9a-fA-F-]+\.jpg$/
export const MEDIA_REF_RE = /^media:[0-9a-zA-Z_-]{8,80}$/
export const ROOM_IMAGE_RE = /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/

const encoder = new TextEncoder()

export function haveTags(category: string): string[] {
  switch (category) {
    case 'Water bottle':
      return ['water bottle', 'bottle']
    case 'Headphones':
      return ['headphones', 'wireless headphones']
    case 'Backpack':
      return ['backpack', 'bag']
    case 'Power bank':
      return ['power bank', 'portable charger']
    default:
      return [category.toLowerCase()]
  }
}

export function sameCity(a: string, b: string): boolean {
  const city = (v: string) => v.replace(/^.*,/, '').trim().toLowerCase()
  const ca = city(a)
  const cb = city(b)
  return ca.length > 0 && ca === cb
}

export function conditionRank(condition: string): number {
  const normalized = condition === 'Like New' ? 'Like new' : condition
  return CONDITIONS.indexOf(normalized as (typeof CONDITIONS)[number])
}

export function itemKey(itemIds: string[]): string {
  return itemIds.join(',')
}

export function pairDocId(itemIds: string[]): string {
  return itemIds.join('__')
}

export function fits(
  a: Pick<ItemDoc, 'terms'>,
  b: Pick<ItemDoc, 'terms' | 'category' | 'condition'>,
  now: number,
): boolean {
  const x = a.terms ?? {}
  const y = b.terms ?? {}
  if (x.expires !== undefined && x.expires <= now) return false
  if (x.avoid?.includes(b.category)) return false
  if (x.quality !== undefined) {
    const rb = conditionRank(b.condition)
    const rq = conditionRank(x.quality)
    if (rb === -1 || rq === -1 || rb > rq) return false
  }
  if (x.minimum !== undefined && (y.value === undefined || y.value < x.minimum)) return false
  if (x.maximum !== undefined && (y.value === undefined || y.value > x.maximum)) return false
  if (x.local && !sameCity(x.area ?? '', y.area ?? '')) return false
  if (x.when && y.when && x.when !== y.when) return false
  return true
}

const STRING_TERM_KEYS = new Set(['area', 'brand', 'colour', 'size', 'quality', 'when'])
const NUMBER_TERM_KEYS = new Set(['minimum', 'maximum', 'expires', 'value'])

export function validateTerms(raw: unknown, now: number): Terms {
  if (raw === undefined || raw === null) return {}
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AppError('Invalid exchange limits')
  }
  const obj = raw as Record<string, unknown>
  if (encoder.encode(JSON.stringify(obj)).length > 3000) {
    throw new AppError('Invalid exchange limits')
  }
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue
    if (NUMBER_TERM_KEYS.has(key)) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new AppError('Invalid exchange limits')
      }
    } else if (key === 'avoid') {
      if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
        throw new AppError('Invalid exchange limits')
      }
    } else if (key === 'local') {
      if (typeof value !== 'boolean') {
        throw new AppError('Invalid exchange limits')
      }
    } else if (STRING_TERM_KEYS.has(key)) {
      if (typeof value !== 'string' || value.length > 80) {
        throw new AppError('Invalid exchange limits')
      }
    } else {
      throw new AppError('Invalid exchange limits')
    }
  }
  const t = obj as Terms
  if (t.minimum !== undefined && t.maximum !== undefined && t.minimum > t.maximum) {
    throw new AppError('Invalid exchange limits')
  }
  if (t.expires !== undefined && t.expires <= now) {
    throw new AppError('Invalid exchange limits')
  }
  if (t.value !== undefined && (t.value < 0 || t.value > 1_000_000)) {
    throw new AppError('Invalid exchange limits')
  }
  if (t.minimum !== undefined && t.minimum < 0) {
    throw new AppError('Invalid exchange limits')
  }
  if (t.maximum !== undefined && t.maximum < 0) {
    throw new AppError('Invalid exchange limits')
  }
  if (t.local && !(t.area ?? '').trim()) {
    throw new AppError('Invalid exchange limits')
  }
  if (t.quality !== undefined && !(CONDITIONS as readonly string[]).includes(t.quality)) {
    throw new AppError('Invalid exchange limits')
  }
  if (t.when !== undefined && t.when !== 'Weekends' && t.when !== 'Weekdays') {
    throw new AppError('Invalid exchange limits')
  }
  const clean: Terms = {}
  for (const [key, value] of Object.entries(t)) {
    if (value !== undefined) (clean as Record<string, unknown>)[key] = value
  }
  return clean
}

export function isMediaRef(path: string): boolean {
  return MEDIA_REF_RE.test(path)
}

export function mediaIdFromRef(path: string): string {
  return path.slice('media:'.length)
}

export function isValidPhotoForUser(uid: string, path: string): boolean {
  if (!path) return true
  if (isMediaRef(path)) return true
  const owner = path.split('/')[0]
  return owner === uid && GENERAL_PHOTO_RE.test(path)
}

export function isBundledAsset(path: string): boolean {
  return path.startsWith('/presenters/') || path.startsWith('/images/')
}

export function isValidItemPhoto(uid: string, path: string): boolean {
  if (!path) return false
  if (isMediaRef(path) || isBundledAsset(path)) return true
  const owner = path.split('/')[0]
  return owner === uid && ITEM_PHOTO_RE.test(path)
}

export function isValidProfilePhoto(uid: string, path: string): boolean {
  if (!path) return true
  if (isMediaRef(path) || isBundledAsset(path)) return true
  const owner = path.split('/')[0]
  return owner === uid && PROFILE_PHOTO_RE.test(path)
}

export function isValidMysteryPhoto(uid: string, path: string): boolean {
  if (!path) return false
  if (isMediaRef(path) || ROOM_IMAGE_RE.test(path)) return true
  const owner = path.split('/')[0]
  return owner === uid && MYSTERY_PHOTO_RE.test(path)
}
