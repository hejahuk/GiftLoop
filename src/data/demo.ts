import { canLoop } from './loops'
import { categories, conditions, valueBands } from './categories'
import { canMatch, matchId } from './matching'
import { createSeed } from './seed'
import type { Listing, Match, Repository, Snapshot } from './types'

function blocked(state: Snapshot, ids: string[]) {
  return state.profiles.some((p) => ids.includes(p.id) && p.blocked?.some((id) => ids.includes(id)))
}
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function ownListing(state: Snapshot, uid: string, id: string) {
  const item = state.listings.find((item) => item.id === id && item.ownerId === uid)
  if (item?.status !== 'active') throw new Error('This listing can no longer be edited.')
  return item
}

function availableTarget(state: Snapshot, uid: string, id: string) {
  const target = state.listings.find((item) => item.id === id)
  if (target?.status !== 'active' || target.ownerId === uid || blocked(state, [uid, target.ownerId])) {
    throw new Error('Choose an active listing from another person.')
  }
  return target
}

function cancelPending(state: Snapshot, itemIds: string[], time: number) {
  for (const match of state.matches) {
    if (match.status === 'pending' && match.itemIds.some((id) => itemIds.includes(id))) {
      match.status = 'cancelled'
      match.accepted = []
      match.updatedAt = time
    }
  }
}

function existingPair(state: Snapshot, id: string, targetId: string) {
  const key = matchId(id, targetId)
  return state.matches.find((m) => m.id === key)
}

function requestSwap(state: Snapshot, uid: string, id: string, targetId: string, time: number) {
  const item = ownListing(state, uid, id)
  const target = availableTarget(state, uid, targetId)
  if (item.mystery || target.mystery) throw Error('Mystery boxes only swap through automatic matching.')
  const previous = existingPair(state, id, targetId)
  const targets = (item.wantedItemIds ??= [])
  if (!targets.includes(targetId)) {
    if (targets.length >= 64) throw new Error('Choose fewer wanted items.')
    targets.push(targetId)
    item.updatedAt = time
  }
  // This edits only the exact interest, leaving other approvals intact.
  if (previous?.status === 'pending') {
    if (!previous.requestedBy) {
      previous.requestedBy = uid
      previous.updatedAt = time
    }
    return previous.id
  }
  return openPair(state, item, target, uid, time, previous)
}

function openPair(
  state: Snapshot,
  item: Listing,
  other: Listing,
  requestedBy: string | null,
  time: number,
  previous?: Match,
) {
  const [a, b] = item.id < other.id ? [item, other] : [other, item]
  const match: Match = {
    id: matchId(a.id, b.id),
    revision: previous ? (previous.revision ?? 1) + 1 : 1,
    itemIds: [a.id, b.id],
    userIds: [a.ownerId, b.ownerId],
    requestedBy,
    accepted: [],
    status: 'pending',
    createdAt: time,
    updatedAt: time,
  }
  if (previous) Object.assign(previous, match)
  else state.matches.push(match)
  return match.id
}

function findMatches(state: Snapshot, item: Listing, oldTargets: string[], time: number) {
  // Re-evaluate only pairs affected by this listing. Editing the offer
  // requires fresh consent, even if it still fits the same categories.
  cancelPending(state, [item.id], time)
  for (const other of state.listings) {
    if (!canMatch(item, other) || blocked(state, [item.ownerId, other.ownerId])) continue
    const previous = existingPair(state, item.id, other.id)
    const outgoing = item.wantedItemIds?.includes(other.id)
    const incoming = other.wantedItemIds?.includes(item.id)
    const newInterest = outgoing && !oldTargets.includes(other.id)
    // Changing a description must not re-send a declined request.
    if (previous?.status === 'declined' && previous.requestedBy && !newInterest) continue
    let requestedBy = outgoing ? item.ownerId : incoming ? other.ownerId : null
    if (incoming && outgoing && !newInterest && previous?.requestedBy)
      requestedBy = previous.requestedBy
    openPair(state, item, other, requestedBy, time, previous)
  }
}

function resolveItems(state: Snapshot, ids: Match['itemIds']) {
  return ids.map((id) => {
    const item = state.listings.find((listing) => listing.id === id)
    if (!item) throw new Error('One of these items is no longer available.')
    return item
  })
}

function currentSwap(state: Snapshot, uid: string, id: string) {
  const match = state.matches.find((m) => m.id === id && m.userIds.includes(uid))
  if (match?.status !== 'pending' && match?.status !== 'confirmed') {
    throw new Error('This swap is no longer available.')
  }
  const items = resolveItems(state, match.itemIds)
  const valid =
    match.status === 'confirmed'
      ? items.every((item) => item.status === 'reserved' && item.swapId === id)
      : match.userIds.length === 2 && items.length > 2
        ? items.every((i) => i.status === 'active' && match.userIds.includes(i.ownerId))
        : items.length >= 3
          ? canLoop(items)
          : canMatch(items[0], items[1])
  if (!valid) throw new Error('One of these items is no longer available.')
  return { match, items }
}

function pendingSwap(state: Snapshot, uid: string, id: string) {
  const swap = currentSwap(state, uid, id)
  if (swap.match.status !== 'pending') throw new Error('This swap is already confirmed.')
  return swap
}

// Volatile fixture, never used as a fallback for a configured Supabase project.
const spaces = new Map<
  string,
  {
    snapshot: Snapshot
    listeners: Set<() => void>
    codes: Map<string, { code: string; expires: number }>
  }
>()
export function createDemo(seed = createSeed, name = newId()): Repository {
  if (!spaces.has(name)) spaces.set(name, { snapshot: seed(), listeners: new Set(), codes: new Map() })
  const space = spaces.get(name)!
  const codes = space.codes
  let userId = space.snapshot.uid
  function chooseUser(id: string) {
    userId = id
  }
  const listeners = new Set<{ next: (s: Snapshot) => void }>()
  async function transaction() {
    return { state: space.snapshot }
  }
  function expire(state: Snapshot) {
    const now = Date.now(),
      expired = state.listings.filter(
        (i) => i.status === 'active' && i.terms?.expires && i.terms.expires <= now,
      )
    for (const item of expired) {
      item.status = 'paused'
      item.revision = (item.revision ?? 1) + 1
    }
    if (expired.length)
      cancelPending(
        state,
        expired.map((i) => i.id),
        now,
      )
    return !!expired.length
  }
  function refresh() {
    expire(space.snapshot)
    show(space.snapshot)
  }
  async function write<T>(change: (s: Snapshot, uid: string) => T) {
    const state = structuredClone(space.snapshot)
    expire(state)
    const result = change(state, userId)
    for (const m of state.matches)
      if (m.status === 'pending') {
        delete m.receipts
        delete m.meeting
        delete m.verified
        delete m.arrived
        delete m.disputed
      }
    if (state.matches.some((m) => m.status === 'pending' && blocked(state, m.userIds)))
      throw Error('Exchange unavailable')
    space.snapshot = state
    space.listeners.forEach((fn) => fn())
    return result
  }
  function show(state: Snapshot) {
    const uid = userId ?? state.uid
    const matches = state.matches.filter((match) => match.userIds.includes(uid))
    const visible = new Set(matches.map((match) => match.id))
    const messages = state.messages.filter((message) => visible.has(message.matchId))
    const mine = state.profiles.find((p) => p.id === uid)!
    const hidden = new Set(
      state.profiles
        .filter((p) => mine.blocked?.includes(p.id) || p.blocked?.includes(uid))
        .map((p) => p.id),
    )
    const blockedMembers = state.profiles
      .filter((p) => mine.blocked?.includes(p.id))
      .map(({ id, name }) => ({ id, name }))
    const listings = state.listings
      .filter(
        (i) =>
          (i.status !== 'active' || !hidden.has(i.ownerId)) &&
          (i.status !== 'paused' || i.ownerId === uid),
      )
      .map((item) => {
        if (item.ownerId === uid) return item
        const { wantedItemIds, ...publicItem } = item
        if (
          item.mystery &&
          !matches.some(
            (m) => m.id === item.swapId && m.status === 'completed' && m.openedBy?.includes(uid),
          )
        ) {
          return {
            ...publicItem,
            photo: '/gift-mascot.webp',
            name: 'Mystery box · ' + item.category,
            description: '',
            sealed: true,
            angles: [],
          }
        }
        return publicItem
      })
    const profiles = state.profiles.map(
      ({ saved, interests, meetup, availability, blocked, reports, ...p }) => (p.id === uid ? mine : p),
    )
    for (const listener of listeners)
      listener.next({
        ...state,
        profiles,
        uid,
        listings,
        matches,
        messages,
        ...(blockedMembers.length ? { blockedMembers } : {}),
      })
  }

  return {
    subscribe(next) {
      const listener = { next }
      listeners.add(listener)
      space.listeners.add(refresh)
      queueMicrotask(refresh)
      const timer =
        typeof window !== 'undefined'
          ? window.setInterval(() => {
              if (expire(space.snapshot)) refresh()
            }, 15000)
          : undefined
      return () => {
        clearInterval(timer)
        listeners.delete(listener)
        if (!listeners.size) space.listeners.delete(refresh)
      }
    },
    async switchUser(id) {
      const { state } = await transaction()
      if (!state.profiles.some((p) => p.id === id)) throw new Error('Profile not found.')
      chooseUser(id)
      show(state)
    },
    async reset() {
      codes.clear()
      const fresh = seed()
      chooseUser(fresh.uid)
      await write((state) => {
        delete state.ratings
        Object.assign(state, fresh)
      })
    },
    personal(op, args) {
      return write((state, uid) => {
        const p = state.profiles.find((x) => x.id === uid)!
        if (op === 'preferences') {
          p.interests = String(args.interests)
          p.meetup = String(args.meetup)
          p.availability = String(args.availability)
          return
        }
        const id = String(args.target)
        if (id === uid || !state.profiles.some((x) => x.id === id)) throw Error('Member unavailable')
        if (op === 'report') {
          if (String(args.reason ?? '').trim().length < 3) throw Error('Provide a reason')
          ;(p.reports ??= []).push({ ...args })
          return
        }
        p.blocked = (p.blocked ?? []).filter((i) => i !== id)
        if (op === 'block') {
          p.blocked.push(id)
          for (const m of state.matches)
            if (m.userIds.includes(id) && m.userIds.includes(uid) && m.status === 'pending') {
              m.status = 'cancelled'
              m.accepted = []
            }
        }
      })
    },
    editProfile(changes) {
      return write((state, uid) => {
        const profile = state.profiles.find((p) => p.id === uid)
        if (!profile) throw new Error('Profile not found.')
        const next = { ...profile, ...changes, id: uid }
        if (!next.name.trim() || next.name.length > 100 || next.location.length > 140) {
          throw new Error('Please check your name and location.')
        }
        Object.assign(profile, next)
      })
    },
    saveInterest(id, saving) {
      return write((state, uid) => {
        const me = state.profiles.find((p) => p.id === uid)!
        if (saving) availableTarget(state, uid, id)
        me.saved = (me.saved ?? []).filter((key) => key !== id)
        if (saving) me.saved.unshift(id)
      })
    },
    saveListing(input, id) {
      return write((state, uid) => {
        const time = Date.now()
        const { name, category, condition, description, photo } = input
        const wants = Array.from(new Set(input.wants.filter(Boolean)))
        const existing = id ? ownListing(state, uid, id) : undefined
        const oldTargets = existing?.wantedItemIds ?? []
        const wantedItemIds = [...new Set(input.wantedItemIds ?? oldTargets)]
        if (input.wantedItemIds) {
          for (const target of wantedItemIds)
            if (availableTarget(state, uid, target).mystery)
              throw Error('Mystery boxes require automatic matching.')
        }
        if (
          !name.trim() ||
          !photo ||
          !category ||
          !condition ||
          !(wants.length || wantedItemIds.length)
        ) {
          throw new Error('Add a name, photo, category, condition and at least one wanted item.')
        }
        if (
          !conditions.includes(condition) ||
          ![category, ...wants].every((c) => categories.includes(c))
        ) {
          throw new Error('Choose a condition and categories from the available options.')
        }
        if (
          name.length > 100 ||
          description.length > 3000 ||
          wants.length > 64 ||
          wantedItemIds.length > 64
        ) {
          throw new Error('Please shorten the listing or choose fewer wanted items.')
        }
        const angles = input.angles ?? existing?.angles ?? []
        if (angles.length > 11) throw Error('Choose up to 11 extra angles.')
        if (existing && !!existing.mystery !== !!input.mystery)
          throw Error('The listing type cannot be changed.')
        if (
          input.mystery &&
          (!valueBands.includes(input.mystery) ||
            wantedItemIds.length ||
            angles.length ||
            !wants.length)
        )
          throw Error('Choose a value range, categories and one private photo.')
        if (existing && input.revision != null && input.revision !== (existing.revision ?? 1))
          throw Error('The listing changed. Open it again.')
        if (input.terms && !existing && wants.length + wantedItemIds.length < 3)
          throw Error('Choose at least three different wants.')
        const fields = {
          terms: input.terms,
          mystery: input.mystery,
          angles,
          revision: existing ? (existing.revision ?? 1) + 1 : 1,
          name,
          category,
          condition,
          description,
          photo,
          wants,
          wantedItemIds,
          updatedAt: time,
        }
        const item: Listing = existing
          ? Object.assign(existing, fields)
          : { ...fields, id: newId(), ownerId: uid, status: 'active', createdAt: time }
        if (!existing) state.listings.push(item)
        findMatches(state, item, oldTargets, time)
        return item.id
      })
    },
    request(id, targetId) {
      return write((state, uid) => requestSwap(state, uid, id, targetId, Date.now()))
    },
    counter(id, offerId, revision = 1, offerRevision = 1) {
      return write((state, uid) => {
        const { match, items } = pendingSwap(state, uid, id)
        if (items.length !== 2 || items.some((i) => i.mystery))
          throw new Error('Only two-person swaps can change offers.')
        if ((match.revision ?? 1) !== revision)
          throw new Error('The offer changed. Reopen it to review the updated items.')
        if ((ownListing(state, uid, offerId).revision ?? 1) !== offerRevision)
          throw new Error('The replacement item changed. Choose it again.')
        const targetId = items[1 - match.userIds.indexOf(uid)].id
        const alternative = existingPair(state, offerId, targetId)
        if (alternative?.status === 'pending' || alternative?.status === 'confirmed') {
          throw new Error('You already have a swap for these items.')
        }
        const time = Date.now()
        const next = requestSwap(state, uid, offerId, targetId, time)
        match.status = 'declined'
        match.updatedAt = time
        return next
      })
    },
    bundle(selection, previous) {
      return write((state, uid) => {
        const ids = selection.map((i) => i.id)
        const list = resolveItems(state, ids)
        const members = [...new Set(list.map((i) => i.ownerId))].sort()
        const n = list.filter((i) => i.ownerId === uid).length
        if (
          ids.length < 2 ||
          members.length !== 2 ||
          !n ||
          n > 4 ||
          ids.length - n > 4 ||
          list.some((i) => i.status !== 'active' || i.mystery) ||
          new Set(ids).size !== ids.length
        )
          throw Error('Choose 1 to 4 active items each from two people.')
        if (list.some((i, k) => (i.revision ?? 1) !== (selection[k].revision ?? 1)))
          throw Error('A listing changed. Review the bundle again.')
        const id = ids.length === 2 ? matchId(ids[0], ids[1]) : 'bundle_' + ids.sort().join('_')
        const existing = state.matches.find((m) => m.id === id)
        if (existing && existing.status !== 'declined' && existing.status !== 'cancelled')
          throw Error('These items already have a trade together.')
        const time = Date.now()
        if (previous) {
          const { match } = pendingSwap(state, uid, previous.id)
          if (
            match.userIds.length !== 2 ||
            !match.userIds.every((u) => members.includes(u)) ||
            (match.revision ?? 1) !== (previous.revision ?? 1)
          )
            throw Error('The offer changed. Review it again.')
          match.status = 'declined'
          match.updatedAt = time
        }
        if (ids.length === 2)
          return requestSwap(
            state,
            uid,
            list.find((i) => i.ownerId === uid)!.id,
            list.find((i) => i.ownerId !== uid)!.id,
            time,
          )
        const result: Match = {
          id,
          itemIds: ids,
          userIds: [members[0], members[1]],
          revision: existing ? (existing.revision ?? 1) + 1 : 1,
          status: 'pending',
          accepted: [],
          requestedBy: uid,
          createdAt: time,
          updatedAt: time,
        }
        if (existing) Object.assign(existing, result)
        else state.matches.push(result)
        return id
      })
    },
    proposeLoop(itemIds, itemRevisions = itemIds.map(() => 1)) {
      return write((state, uid) => {
        const items = resolveItems(state, itemIds)
        if (!canLoop(items) || items[0].ownerId !== uid) {
          throw new Error('Choose 3 to 8 active listings that match in a loop, starting with yours.')
        }
        if (
          itemRevisions.length !== items.length ||
          items.some((item, i) => (item.revision ?? 1) !== itemRevisions[i])
        )
          throw new Error('A listing changed. Review the loop again.')
        // Rotating the cycle preserves who receives which item. Sorting all
        // three would collapse two different directions into the same swap.
        const start = itemIds.indexOf([...itemIds].sort()[0])
        const ring = [...items.slice(start), ...items.slice(0, start)]
        const id = ring.map((x) => x.id).join('_')
        const previous = state.matches.find((match) => match.id === id)
        if (previous?.status === 'pending') return id
        if (previous && previous.status !== 'cancelled') {
          throw new Error('This loop is closed.')
        }
        const time = Date.now()
        const proposal: Match = {
          id,
          revision: previous ? (previous.revision ?? 1) + 1 : 1,
          itemIds: ring.map((x) => x.id),
          userIds: ring.map((x) => x.ownerId),
          requestedBy: uid,
          accepted: [uid],
          status: 'pending',
          createdAt: time,
          updatedAt: time,
        }
        if (previous) Object.assign(previous, proposal)
        else state.matches.push(proposal)
        return id
      })
    },
    pause(id, paused) {
      return write((state, uid) => {
        const item = state.listings.find((i) => i.id === id && i.ownerId === uid && !i.mystery)
        if (item?.status !== (paused ? 'active' : 'paused')) throw Error('Listing unavailable')
        item.status = paused ? 'paused' : 'active'
        item.revision = (item.revision ?? 1) + 1
        if (!paused && item.terms?.expires && item.terms.expires <= Date.now())
          delete item.terms.expires
        findMatches(state, item, item.wantedItemIds ?? [], Date.now())
      })
    },
    deleteListing(id) {
      return write((state, uid) => {
        const item = ownListing(state, uid, id)
        item.status = 'deleted'
        item.updatedAt = Date.now()
        cancelPending(state, [id], item.updatedAt)
      })
    },
    accept(id, revision = 1) {
      return write((state, uid) => {
        const { match, items } = pendingSwap(state, uid, id)
        if ((match.revision ?? 1) !== revision)
          throw new Error('The offer changed. Reopen it to review the updated items.')
        if (match.accepted.includes(uid)) return
        match.accepted.push(uid)
        match.updatedAt = Date.now()
        if (match.userIds.every((user) => match.accepted.includes(user))) {
          match.status = 'confirmed'
          for (const item of items) {
            item.status = 'reserved'
            item.swapId = id
            item.updatedAt = match.updatedAt
          }
          cancelPending(state, match.itemIds, match.updatedAt)
        }
      })
    },
    decline(id) {
      return write((state, uid) => {
        const { match } = pendingSwap(state, uid, id)
        match.status = 'declined'
        match.updatedAt = Date.now()
      })
    },
    unwrap(id) {
      return write((state, uid) => {
        const match = state.matches.find((m) => m.id === id && m.userIds.includes(uid))
        if (
          !match ||
          match.status !== 'completed' ||
          !state.listings.some((i) => i.swapId === id && i.mystery && i.ownerId !== uid)
        )
          throw Error('Complete a mystery swap before opening your gift.')
        match.openedBy = [...new Set([...(match.openedBy ?? []), uid])]
      })
    },
    meet(reference, op, args) {
      return write((state, uid) => {
        const { match: m, items } = currentSwap(state, uid, reference.id)
        if (m.status !== 'confirmed' || m.disputed || (m.revision ?? 1) !== (reference.revision ?? 1))
          throw Error('Exchange unavailable or changed')
        const key = (user: string) => m.id + ':' + (m.revision ?? 1) + ':' + user
        if (op === 'code') {
          const code = newId().slice(0, 12)
          codes.set(key(uid), { code, expires: Date.now() + 300000 })
          return code
        }
        if (op === 'verify') {
          const supplier = m.userIds[(m.userIds.indexOf(uid) + 1) % m.userIds.length]
          const found = codes.get(key(supplier))
          if (
            !found ||
            found.expires <= Date.now() ||
            found.code !== String(args.code).toLowerCase().trim()
          )
            throw Error('Incorrect or expired exchange code')
          codes.delete(key(supplier))
          m.verified = [...new Set([...(m.verified ?? []), uid])]
        } else if (op === 'arrive') m.arrived = [...new Set([...(m.arrived ?? []), uid])]
        else if (op === 'schedule' && !m.receipts?.length && !m.arrived?.length) {
          const place = String(args.place ?? '').trim(),
            time = Number(args.time)
          if (place.length < 2 || place.length > 120 || !(time > Date.now()))
            throw Error('Choose a public place and a future time')
          m.meeting = { place, time }
        } else if (op === 'cancel' && !m.receipts?.length) {
          m.status = 'cancelled'
          m.accepted = []
          for (const item of items) {
            item.status = 'active'
            delete item.swapId
            item.revision = (item.revision ?? 1) + 1
          }
        } else if (op === 'dispute' && String(args.reason ?? '').trim().length >= 3) m.disputed = true
        else throw Error('Action unavailable')
        m.updatedAt = Date.now()
        return 'recorded'
      })
    },
    complete(id, reference) {
      return write((state, uid) => {
        const { match, items } = currentSwap(state, uid, id)
        if (match.status !== 'confirmed') throw new Error('Everyone must accept first.')
        if (
          match.disputed ||
          (reference &&
            ((reference.revision ?? 1) !== (match.revision ?? 1) ||
              reference.itemIds.join('/') !== match.itemIds.join('/')))
        )
          throw Error('Exchange unavailable or changed')
        match.receipts = [...new Set([...(match.receipts ?? []), uid])]
        match.updatedAt = Date.now()
        if (!match.userIds.every((id) => match.receipts!.includes(id))) return false
        match.status = 'completed'
        match.updatedAt = Date.now()
        for (const item of items) {
          item.status = 'swapped'
          item.updatedAt = match.updatedAt
        }
        return true
      })
    },
    rate(id, stars) {
      return write((state, uid) => {
        const match = state.matches.find((m) => m.id === id && m.userIds.includes(uid))
        const partner = match?.userIds[(match.userIds.indexOf(uid) + 1) % match.userIds.length]
        if (match?.status !== 'completed' || !partner) {
          throw new Error('You can only rate someone after completing a swap with them.')
        }
        if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
          throw new Error('Choose a rating from 1 to 5 stars.')
        }
        const ratings = (state.ratings ??= [])
        if (ratings.some((rating) => rating.matchId === id && rating.fromId === uid)) {
          throw new Error('You already rated this swap.')
        }
        ratings.push({ matchId: id, fromId: uid, toId: partner, stars })
      })
    },
    sendMessage(id, text, photo = '') {
      return write((state, uid) => {
        const { match } = currentSwap(state, uid, id)
        if (blocked(state, match.userIds)) throw Error('Chat unavailable')
        if (!text.trim() && !photo) throw new Error('Write a message or add a photo.')
        if (text.length > 4000) throw new Error('Messages can be up to 4,000 characters.')
        state.messages.push({
          id: newId(),
          matchId: id,
          senderId: uid,
          text: text.trim(),
          photo,
          createdAt: Date.now(),
        })
      })
    },
    async upload(file, kind, id) {
      if (file.type !== 'image/jpeg' || !file.size || file.size > 5 * 1024 * 1024) {
        throw new Error('Choose a JPEG photo up to 5 MB.')
      }
      if (kind === 'chats') {
        const { state } = await transaction()
        currentSwap(state, userId ?? state.uid, id ?? '')
      }
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = () => reject(new Error('Could not read the photo. Please try again.'))
        reader.readAsDataURL(file)
      })
    },
  }
}

export const demo = createDemo()
