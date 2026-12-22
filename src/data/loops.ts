import type { Listing, Profile, Snapshot } from './types'
import { sameCity } from './matching'

type Member = { item: Listing; person: Profile }
// Relative to the viewer, the order is self, person giving to self, recipient of self's item.
export type Loop = [Member, Member, Member]

export const loopIds = (loop: Loop): [string, string, string] => [
  loop[0].item.id,
  loop[1].item.id,
  loop[2].item.id,
]

// Candidates are computed from public categories. The server checks all three edges again on invite.
export function findLoops(data: Snapshot, local: boolean): Loop[] {
  const people = new Map(data.profiles.map((person) => [person.id, person]))
  const me = people.get(data.uid)
  if (!me || (local && !me.location)) return []
  const offers = new Map<string, Member[]>()
  const mine: Member[] = []
  for (const item of data.listings) {
    if (item.mystery || item.status !== 'active') continue
    const person = people.get(item.ownerId)
    if (!person || (local && !sameCity(me.location, person.location))) continue
    if (item.ownerId === me.id) mine.push({ item, person })
    else {
      if (!offers.has(item.category)) offers.set(item.category, [])
      offers.get(item.category)!.push({ item, person })
    }
  }
  // Normalize existing loops to the viewer's position. Reversing the direction
  // describes a different exchange, so sorting the three IDs would be wrong.
  const excluded = new Set<string>()
  for (const match of data.matches) {
    const i = match.userIds.indexOf(me.id)
    if (
      i < 0 ||
      match.userIds.length !== 3 ||
      match.itemIds.length !== 3 ||
      match.status === 'cancelled'
    )
      continue
    excluded.add([...match.itemIds.slice(i), ...match.itemIds.slice(0, i)].join('/'))
  }
  const results: Loop[] = []
  for (const self of mine) {
    for (const wanted of self.item.wants) {
      for (const from of offers.get(wanted) ?? []) {
        for (const wantedByFrom of from.item.wants) {
          for (const to of offers.get(wantedByFrom) ?? []) {
            if (to.person.id === from.person.id || !to.item.wants.includes(self.item.category)) continue
            const loop: Loop = [self, from, to]
            const key = loopIds(loop).join('/')
            if (excluded.has(key)) continue
            excluded.add(key)
            results.push(loop)
          }
        }
      }
    }
  }
  return results.sort((a, b) => loopIds(a).join('/').localeCompare(loopIds(b).join('/')))
}
