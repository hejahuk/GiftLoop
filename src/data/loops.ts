import type { Listing, Profile, Snapshot } from './types'
import { sameCity } from './matching'
import { compatible } from './terms'

export type Member = { item: Listing; person: Profile }
export type Loop = Member[]
export const loopIds = (loop: Loop) => loop.map((m) => m.item.id)
export const loopLabel = (n: number) => (n === 3 ? 'Three-way swap' : n + '-person loop')
export function ringKey(ids: string[]) {
  const first = ids.indexOf(ids.reduce((x, y) => (x < y ? x : y)))
  return [...ids.slice(first), ...ids.slice(0, first)].join('/')
}
export const rank = (member: Member, next: Member) => member.item.wants.indexOf(next.item.category) + 1
export function preference(loop: Loop, now = Date.now()) {
  let score = 0
  loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length]
    score += 100 / Math.max(1, rank(a, b))
    if (sameCity(a.item.terms?.area || a.person.location, b.item.terms?.area || b.person.location))
      score += 12
    score += Math.min(15, Math.max(0, (now - a.item.createdAt) / 86400000))
  })
  return score / loop.length
}
export function canLoop(items: Listing[], now = Date.now()) {
  return (
    items.length >= 3 &&
    items.length <= 8 &&
    new Set(items.map((i) => i.ownerId)).size === items.length &&
    items.every((a, i) => {
      const b = items[(i + 1) % items.length]
      return (
        !a.mystery && a.status === 'active' && a.wants.includes(b.category) && compatible(a, b, now)
      )
    })
  )
}

type Query = {
  viewer?: string
  local?: boolean
  min?: number
  max?: number
  limit?: number
  budget?: number
  now?: number
}
// Each directed edge means "would receive from". The physical items move in reverse.
// Index categories once. Bound edge visits as well as answers on dense catalogs.
export function discover(data: Pick<Snapshot, 'listings' | 'profiles' | 'matches'>, query: Query = {}) {
  const { viewer, local = false, min = 2, limit = 120, budget = 60000, now = Date.now() } = query
  const max = Math.min(8, query.max ?? 6)
  const people = new Map(data.profiles.map((p) => [p.id, p]))
  const me = viewer && people.get(viewer)
  const groups = new Map<string, Member[]>()
  const roots: Member[] = []
  const excluded = new Set(
    data.matches
      .filter((m) => m.userIds.length === m.itemIds.length && m.status !== 'cancelled')
      .map((m) => ringKey(m.itemIds)),
  )
  const order = (a: Member, b: Member) =>
    a.item.createdAt - b.item.createdAt || a.item.id.localeCompare(b.item.id)
  for (const item of data.listings) {
    if (item.status !== 'active' || item.mystery || (item.terms?.expires && item.terms.expires <= now))
      continue
    const person = people.get(item.ownerId)
    if (!person || (local && (!me || !sameCity(me.location, person.location)))) continue
    const member = { item, person }
    if (!viewer || person.id === viewer) roots.push(member)
    if (!groups.has(item.category)) groups.set(item.category, [])
    groups.get(item.category)!.push(member)
  }
  for (const list of groups.values()) list.sort(order)
  // Restrict the final hop to sellers who actually want the root category.
  // This prevents dense non-closing branches exhausting the visit limit.
  const closing = new Map<string, Map<string, Member[]>>()
  for (const [category, list] of groups) {
    const reverse = new Map<string, Member[]>()
    closing.set(category, reverse)
    for (const member of list)
      for (const want of member.item.wants) {
        if (!reverse.has(want)) reverse.set(want, [])
        reverse.get(want)!.push(member)
      }
  }
  const found: { loop: Loop; score: number; key: string }[] = []
  let visits = 0
  const full = () => visits >= budget || found.length >= limit * 4
  const path: Loop = [],
    used = new Set<string>()
  function walk(node: Member, depth: number) {
    const start = path[0] ?? node
    path.push(node)
    used.add(node.person.id)
    if (path.length === depth) {
      ++visits
      if (node.item.wants.includes(start.item.category) && compatible(node.item, start.item, now)) {
        const key = ringKey(loopIds(path))
        if (!excluded.has(key)) {
          excluded.add(key)
          found.push({ loop: path.slice(), key, score: preference(path, now) })
        }
      }
    } else {
      outer: for (const category of node.item.wants) {
        const candidates =
          path.length === depth - 1
            ? closing.get(category)?.get(start.item.category)
            : groups.get(category)
        for (const next of candidates ?? []) {
          if (full()) break outer
          ++visits
          if (used.has(next.person.id) || (!viewer && next.item.id < start.item.id)) continue
          if (
            next.person.blocked?.some((u) => used.has(u)) ||
            path.some((p) => p.person.blocked?.includes(next.person.id))
          )
            continue
          if (compatible(node.item, next.item, now) && !full()) walk(next, depth)
        }
      }
    }
    path.pop()
    used.delete(node.person.id)
  }
  roots.sort(order)
  for (let size = Math.max(2, min); size <= max && !full(); size++) {
    for (const root of roots) {
      if (full()) break
      walk(root, size)
    }
  }
  found.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key))
  return {
    loops: found.slice(0, limit).map((x) => x.loop),
    visits,
    truncated: full() || found.length > limit,
  }
}
export function findLoops(data: Snapshot, local: boolean, max = 6) {
  return discover(data, { viewer: data.uid, min: 3, max, local }).loops
}

// Select disjoint participants for one simultaneous round. Exact branch and
// bound on small sets. Retain the best feasible assignment on larger sets.
export function allocate(loops: Loop[], budget = 40000) {
  const options = loops
    .map((loop) => ({ loop, ids: loop.map((m) => m.person.id), score: preference(loop) }))
    .sort((a, b) => b.ids.length - a.ids.length || b.score - a.score)
  const used = new Set<string>(),
    chosen: Loop[] = []
  let best: Loop[] = [],
    covered = 0,
    score = -1,
    visits = 0
  const remaining = Array(options.length + 1).fill(0)
  for (let i = options.length - 1; i >= 0; i--) remaining[i] = remaining[i + 1] + options[i].ids.length
  function search(i: number, points: number) {
    if (++visits > budget) return
    if (used.size > covered || (used.size === covered && points > score)) {
      best = chosen.slice()
      covered = used.size
      score = points
    }
    if (i === options.length || used.size + remaining[i] < covered) return
    const choice = options[i]
    if (choice.ids.every((id) => !used.has(id))) {
      choice.ids.forEach((id) => used.add(id))
      chosen.push(choice.loop)
      search(i + 1, points + choice.score * choice.ids.length)
      chosen.pop()
      choice.ids.forEach((id) => used.delete(id))
    }
    search(i + 1, points)
  }
  search(0, 0)
  return best
}
