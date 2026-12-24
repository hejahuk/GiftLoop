import { allocate, discover, type Loop } from '../data/loops'
import type { Profile, Listing } from '../data/types'
import type { Gesture } from './actions'

export const themes = {
  plaza: 'Riverside town',
  winter: 'Christmas town',
  campus: 'Campus quad',
  party: 'Gift party',
}
export type Theme = keyof typeof themes
export type Step = {
  seat: string
  x: number
  z: number
  heading: number
  stamp: number
  gesture?: Gesture
}
export type Stand = {
  plot?: number
  listing?: string
  version?: number
  category?: string
  condition?: string
  description?: string
  brand?: string
  size?: string
  colour?: string
  wanted?: string[]
  image?: string
  avatarPath?: string
  arrange?: boolean
  trade?: string
  step?: Step
  id: string
  name: string
  gift: string
  photo?: string
  avatar?: string
  wants: string[]
  ready?: boolean
  online?: boolean
}
export type MapOfGifts = Record<string, string> // recipient -> supplier
export type Network = { people: Stand[]; from: MapOfGifts }
export const colors = [
  '#ff5167',
  '#6857eb',
  '#13ae92',
  '#ff912d',
  '#3484df',
  '#c54296',
  '#09828c',
  '#df603c',
]
export function plotColor(index: number) {
  return colors[index % colors.length]
}
export type Quality = 'Low' | 'Medium' | 'High'

export function routes(loops: Loop[]): MapOfGifts {
  return Object.fromEntries(
    loops.flatMap((loop) =>
      loop.map(({ person }, i) => [person.id, loop[(i + 1) % loop.length].person.id]),
    ),
  )
}

export function listingNetwork(loop: Loop): Network {
  return {
    people: loop.map(({ person, item }) => ({
      id: person.id,
      name: person.name,
      gift: item.name,
      category: item.category,
      condition: item.condition,
      description: item.description,
      brand: item.terms?.brand,
      colour: item.terms?.colour,
      size: item.terms?.size,
      photo: item.photo,
      avatar: person.photo,
      wants: loop.filter((other) => item.wants.includes(other.item.category)).map((m) => m.person.id),
    })),
    from: routes([loop]),
  }
}

// The presentation sends its sample inventory through the same graph as Loop Finder.
export function sample(variant: 'ring' | 'pair' | 'rematch', show = true): Network {
  const items = ['Headphones', 'Camera', 'Skateboard', 'Film camera']
  const names = ['Mia', 'Sam', 'Alice', 'Min']
  const indexes = variant === 'pair' ? [0, 1] : variant === 'rematch' ? [0, 2, 3] : [0, 1, 2, 3]
  const profiles: Profile[] = indexes.map((i) => ({
    id: String(i),
    name: names[i],
    photo: '/images/' + names[i].toLowerCase() + '.jpg',
    location: '',
    notifyMatches: false,
    notifyMessages: false,
  }))
  const listings: Listing[] = indexes.map((i) => ({
    id: String(i),
    ownerId: String(i),
    name: items[i],
    category: items[i],
    photo: '/images/' + ['headphones.webp', 'camera.webp', 'skateboard.jpg', 'camera.webp'][i],
    condition: 'Excellent',
    description: '',
    wants: i === 0 ? [items[1], items[3]] : i === 2 || variant === 'pair' ? [items[0]] : [items[2]],
    status: 'active',
    createdAt: 1,
    updatedAt: 1,
  }))
  const { loops } = discover({ profiles, listings, matches: [] })
  return {
    ...listingNetwork(profiles.map((person, i) => ({ person, item: listings[i] }))),
    from: show ? routes(allocate(loops)) : {},
  }
}
