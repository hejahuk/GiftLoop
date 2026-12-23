import { createContext, useContext } from 'react'
import type { Loop } from './data/loops'
import type { Listing, Match, Profile, Repository, Snapshot } from './data/types'

export type Route = 'live' | 'items' | 'explore' | 'matches' | 'chats' | 'profile'
export type Panel =
  | { kind: 'listing'; boxTarget?: Listing; item?: Listing; wantedId?: string; returnToOffer?: string }
  | { kind: 'explore'; id: string; offerId?: string }
  | { kind: 'delete' | 'item'; item: Listing }
  | { kind: 'swap' | 'decline' | 'complete' | 'counter'; id: string }
  | { kind: 'alerts' | 'user' | 'profile' | 'reset' }
  | { kind: 'bundle'; target: string; previous?: string }
  | { kind: 'finder'; local: boolean }
  | { kind: 'photo'; url: string }
export type Pair = {
  bundle?: { give: Listing[]; get: Listing[] }
  match: Match
  mine: Listing
  theirs: Listing
  partner: Profile
  loop?: Loop
}

export function pairsFor(data: Snapshot): Pair[] {
  const items = new Map(data.listings.map((i) => [i.id, i]))
  const people = new Map(data.profiles.map((p) => [p.id, p]))
  const pairs: Pair[] = []
  for (const match of data.matches) {
    const index = match.userIds.indexOf(data.uid)
    if (index === -1 || ['declined', 'cancelled'].includes(match.status)) continue
    const count = match.itemIds.length
    if (count > 2 && match.userIds.length === 2) {
      const partner = people.get(match.userIds[1 - index])
      const list = match.itemIds
        .map((id) => items.get(id))
        .filter((i): i is Listing => !!i && (match.status !== 'pending' || i.status === 'active'))
      const give = list.filter((i) => i.ownerId === data.uid)
      const get = list.filter((i) => i.ownerId === partner?.id)
      if (partner && give.length && get.length && give.length + get.length === count)
        pairs.push({ match, mine: give[0], theirs: get[0], partner, bundle: { give, get } })
      continue
    }
    if (count !== match.userIds.length) continue
    // Each member receives the next person's item, wrapping at the end.
    function member(offset: number) {
      const n = (index + offset) % count
      const item = items.get(match.itemIds[n])
      const person = people.get(match.userIds[n])
      if (!item || !person || item.ownerId !== person.id) return
      if (match.status === 'pending' && item.status !== 'active') return
      return { item, person }
    }
    const self = member(0)
    const from = member(1)
    const ring = Array.from({ length: count }, (_, i) => member(i))
    if (!self || !from || ring.some((m) => !m)) continue
    pairs.push({
      match,
      mine: self.item,
      theirs: from.item,
      partner: from.person,
      loop: count > 2 ? (ring as Loop) : undefined,
    })
  }
  return pairs.sort((a, b) => b.match.updatedAt - a.match.updatedAt)
}

export function needsResponse({ match, partner, mine }: Pair) {
  return (
    match.status === 'pending' &&
    !match.accepted.includes(mine.ownerId) &&
    (match.requestedBy !== mine.ownerId || match.accepted.includes(partner.id))
  )
}

export function swapNames({ partner, loop }: Pair) {
  return loop
    ? new Intl.ListFormat('en').format(loop.slice(1).map((m) => firstName(m.person)))
    : partner.name
}

export function requestText({ match, partner, mine, theirs, loop, bundle }: Pair) {
  if (bundle && match.status === 'pending')
    return (
      (match.requestedBy === partner.id ? firstName(partner) + ' offered' : 'You offered') +
      ' a ' +
      match.itemIds.length +
      '-item bundle.'
    )
  if (loop && match.status === 'pending') {
    const inviter = loop.find(({ person }) => person.id === match.requestedBy)
    if (loop.length > 3)
      return (
        (inviter?.person.id === mine.ownerId
          ? 'You started'
          : (inviter ? firstName(inviter.person) : 'Someone') + ' invited you to') +
        ' a ' +
        loop.length +
        '-person loop. ' +
        match.accepted.length +
        ' accepted.'
      )
    if (match.accepted.length === 2)
      return 'Two people accepted the three-way swap for ' + mine.name + '.'
    if (!inviter || inviter.person.id === mine.ownerId)
      return 'You invited two people to a three-way swap.'
    return firstName(inviter.person) + ' invited you to a three-way swap for ' + mine.name + '.'
  }
  if (!match.requestedBy || match.status !== 'pending') return ''
  return match.requestedBy === partner.id
    ? firstName(partner) + ' is interested in your ' + mine.name + '.'
    : 'You requested ' + firstName(partner) + '’s ' + theirs.name + '.'
}

export type AppState = {
  repo: Repository
  data: Snapshot
  me: Profile
  items: Listing[]
  pairs: Pair[]
  route: Route
  detail: string
  playTown: boolean
  go: (to: Route, detail?: string, playTown?: boolean) => void
  open: (panel: Panel | null) => void
  toast: (note: string, error?: boolean) => void
  seen: Record<string, number>
  markRead: (keys: string[]) => void
}
export const AppContext = createContext<AppState | null>(null)
export function useApp() {
  const value = useContext(AppContext)
  if (!value) throw new Error('Missing app context')
  return value
}
export const firstName = (person: Profile) => person.name.trim().split(/\s+/)[0]
export const stateLabel = {
  active: 'Active',
  paused: 'Paused',
  reserved: 'In progress',
  swapped: 'Swapped',
  deleted: 'Deleted',
}
export function timeAgo(timestamp: number) {
  const minutes = Math.floor((Date.now() - timestamp) / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return minutes + 'm ago'
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h ago'
  return Math.floor(minutes / 1440) + 'd ago'
}

export function readableError(e: unknown) {
  if (!(e instanceof Error)) return 'Something went wrong. Please try again.'
  if ('code' in e) {
    switch (e.code) {
      case 'auth/popup-closed-by-user':
        return 'Sign-in was cancelled.'
      case 'auth/popup-blocked':
        return 'Allow pop-ups to sign in with Google.'
      case 'permission-denied':
        return 'This action isn’t available. Check your account or refresh the app.'
      case 'unavailable':
        return 'Can’t connect right now. Please check your connection.'
    }
  }
  return e.message || 'Something went wrong. Please try again.'
}
