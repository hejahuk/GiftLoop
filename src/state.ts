import { createContext, useContext } from 'react'
import type { Listing, Match, Profile, Repository, Snapshot } from './data/types'

export type Route = 'items' | 'explore' | 'matches' | 'chats' | 'profile'
export type Panel =
  | { kind: 'listing'; item?: Listing; wantedId?: string }
  | { kind: 'explore'; id: string; offerId?: string }
  | { kind: 'delete' | 'item'; item: Listing }
  | { kind: 'swap' | 'decline' | 'complete'; id: string }
  | { kind: 'alerts' | 'user' | 'profile' | 'reset' }
  | { kind: 'photo'; url: string }
export type Pair = { match: Match; mine: Listing; theirs: Listing; partner: Profile }

export function pairsFor(data: Snapshot): Pair[] {
  const items = new Map(data.listings.map((i) => [i.id, i]))
  const people = new Map(data.profiles.map((p) => [p.id, p]))
  const pairs: Pair[] = []
  for (const match of data.matches) {
    const index = match.userIds.indexOf(data.uid)
    if (index === -1 || ['declined', 'cancelled'].includes(match.status)) continue
    const mine = items.get(match.itemIds[index])
    const theirs = items.get(match.itemIds[1 - index])
    const partner = people.get(match.userIds[1 - index])
    if (!mine || !theirs || !partner) continue
    if (match.status === 'pending' && (mine.status !== 'active' || theirs.status !== 'active')) continue
    pairs.push({ match, mine, theirs, partner })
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

export function requestText({ match, partner, mine, theirs }: Pair) {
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
  go: (to: Route, detail?: string) => void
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
