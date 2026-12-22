import { compatible } from './terms'
import type { Listing } from './types'

// Listing IDs never contain underscores. Both sides of the swap therefore
// resolve to the same unambiguous document ID regardless of discovery order.
export function matchId(a: string, b: string) {
  return a < b ? `${a}_${b}` : `${b}_${a}`
}

type Offer = Pick<
  Listing,
  | 'status'
  | 'ownerId'
  | 'id'
  | 'category'
  | 'wants'
  | 'wantedItemIds'
  | 'mystery'
  | 'terms'
  | 'condition'
>

export function canMatch(a: Offer, b: Offer) {
  return (
    a.status === 'active' &&
    b.status === 'active' &&
    a.ownerId !== b.ownerId &&
    a.id !== b.id &&
    compatible(a, b) &&
    compatible(b, a) &&
    (a.mystery ?? null) === (b.mystery ?? null) &&
    (a.wantedItemIds?.includes(b.id) === true ||
      b.wantedItemIds?.includes(a.id) === true ||
      (a.wants.includes(b.category) && b.wants.includes(a.category)))
  )
}

// The profile accepts a city, optionally preceded by a neighborhood.
// No coordinates, permissions or external geocoder are needed.
export function sameCity(a: string, b: string) {
  const city = (value: string) => value.split(',').at(-1)?.trim().toLowerCase().normalize('NFC')
  const name = city(a)
  return Boolean(name && name === city(b))
}
