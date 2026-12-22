import { openDB, type DBSchema } from 'idb'
import { categories, conditions } from './categories'
import { canMatch, matchId } from './matching'
import { createSeed } from './seed'
import type { Listing, Match, Repository, Snapshot } from './types'

interface DemoDatabase extends DBSchema {
  demo: { key: string; value: Snapshot }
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

function cancelPending(state: Snapshot, itemIds: string[], time: number) {
  for (const match of state.matches) {
    if (match.status === 'pending' && match.itemIds.some((id) => itemIds.includes(id))) {
      match.status = 'cancelled'
      match.accepted = []
      match.updatedAt = time
    }
  }
}

function findMatches(state: Snapshot, item: Listing, time: number) {
  // Re-evaluate only pairs affected by this listing. Editing the offer
  // requires fresh consent, even if it still fits the same categories.
  cancelPending(state, [item.id], time)
  for (const other of state.listings) {
    if (!canMatch(item, other)) continue
    const [a, b] = item.id < other.id ? [item, other] : [other, item]
    const match: Match = {
      id: matchId(a.id, b.id),
      itemIds: [a.id, b.id],
      userIds: [a.ownerId, b.ownerId],
      accepted: [],
      status: 'pending',
      createdAt: time,
      updatedAt: time,
    }
    const previous = state.matches.find((m) => m.id === match.id)
    if (previous) Object.assign(previous, match)
    else state.matches.push(match)
  }
}

function currentSwap(state: Snapshot, uid: string, id: string) {
  const match = state.matches.find((m) => m.id === id && m.userIds.includes(uid))
  if (match?.status !== 'pending' && match?.status !== 'confirmed') {
    throw new Error('This swap is no longer available.')
  }
  const [a, b] = match.itemIds.map((itemId) => state.listings.find((item) => item.id === itemId))
  if (
    !a ||
    !b ||
    (match.status === 'pending'
      ? !canMatch(a, b)
      : [a, b].some((item) => item.status !== 'reserved' || item.swapId !== id))
  ) {
    throw new Error('One of these items is no longer available.')
  }
  return { match, items: [a, b] }
}

function pendingSwap(state: Snapshot, uid: string, id: string) {
  const swap = currentSwap(state, uid, id)
  if (swap.match.status !== 'pending') throw new Error('This swap is already confirmed.')
  return swap
}

async function openDemo(name: string) {
  return openDB<DemoDatabase>(name, 1, {
    upgrade(db) {
      db.createObjectStore('demo')
    },
  })
}

type Listener = { next: (state: Snapshot) => void; error: (reason: Error) => void }

export function createDemo(seed = createSeed, name = 'giftloop-demo-v1'): Repository {
  const listeners = new Set<Listener>()
  const userKey = name + '-user'
  let userId: string | null = null
  try {
    userId = sessionStorage.getItem(userKey)
  } catch {
    /* Storage disabled */
  }
  let channel: BroadcastChannel | undefined
  let dbPromise: Promise<Awaited<ReturnType<typeof openDemo>> | null> | undefined
  let memory: Snapshot | undefined

  // Each write reads the latest state, checks permissions and commits both
  // listings plus the match in a single read/write transaction across tabs.
  async function transaction<T>(change?: (s: Snapshot, uid: string) => T) {
    const db = await (dbPromise ??= openDemo(name).catch(() => null))
    const tx = db?.transaction('demo', 'readwrite')
    const existing = tx ? await tx.store.get('snapshot') : memory && structuredClone(memory)
    const state = existing ?? seed()
    const result = change?.(state, userId ?? state.uid)
    if (!existing || change) {
      if (tx) await Promise.all([tx.store.put(state, 'snapshot'), tx.done])
      // Private browsers can disable IndexedDB. Keep the demo usable for
      // this session, without silently discarding a failed database write.
      else memory = structuredClone(state)
    }
    return { state, result }
  }

  function show(state: Snapshot) {
    const uid = userId ?? state.uid
    const matches = state.matches.filter((match) => match.userIds.includes(uid))
    const visible = new Set(matches.map((match) => match.id))
    const messages = state.messages.filter((message) => visible.has(message.matchId))
    for (const listener of listeners) listener.next({ ...state, uid, matches, messages })
  }

  async function refresh() {
    try {
      show((await transaction()).state)
    } catch (e) {
      for (const listener of listeners) listener.error(e as Error)
    }
  }

  function chooseUser(id: string) {
    userId = id
    try {
      sessionStorage.setItem(userKey, id)
    } catch {
      /* In-memory session */
    }
  }

  async function write<T>(change: (s: Snapshot, uid: string) => T) {
    const { state, result } = await transaction(change)
    if (!memory && typeof BroadcastChannel !== 'undefined') {
      const updates = channel ?? new BroadcastChannel(name)
      updates.postMessage('refresh')
      if (!channel) updates.close()
    }
    show(state)
    return result as T
  }

  return {
    subscribe(next, error) {
      const listener = { next, error }
      listeners.add(listener)
      if (!channel && typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(name)
        channel.onmessage = refresh
      }
      void refresh()
      return () => {
        listeners.delete(listener)
        if (!listeners.size) {
          channel?.close()
          channel = undefined
        }
      }
    },
    async switchUser(id) {
      const { state } = await transaction()
      if (!state.profiles.some((p) => p.id === id)) throw new Error('Profile not found.')
      chooseUser(id)
      show(state)
    },
    async reset() {
      const fresh = seed()
      chooseUser(fresh.uid)
      await write((state) => {
        delete state.ratings
        Object.assign(state, fresh)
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
    saveListing(input, id) {
      return write((state, uid) => {
        const time = Date.now()
        const { name, category, condition, description, photo } = input
        const wants = Array.from(new Set(input.wants.filter(Boolean)))
        if (!name.trim() || !photo || !category || !condition || !wants.length) {
          throw new Error('Add a name, photo, category, condition and at least one wanted item.')
        }
        if (
          !conditions.includes(condition) ||
          ![category, ...wants].every((c) => categories.includes(c))
        ) {
          throw new Error('Choose a condition and categories from the available options.')
        }
        if (name.length > 100 || description.length > 3000 || wants.length > 64) {
          throw new Error('Please shorten the listing or choose fewer wanted items.')
        }
        const fields = { name, category, condition, description, photo, wants, updatedAt: time }
        const item: Listing = id
          ? Object.assign(ownListing(state, uid, id), fields)
          : { ...fields, id: newId(), ownerId: uid, status: 'active', createdAt: time }
        if (!id) state.listings.push(item)
        findMatches(state, item, time)
        return item.id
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
    accept(id) {
      return write((state, uid) => {
        const { match, items } = pendingSwap(state, uid, id)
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
    complete(id) {
      return write((state, uid) => {
        const { match, items } = currentSwap(state, uid, id)
        if (match.status !== 'confirmed') throw new Error('Both people must accept first.')
        match.status = 'completed'
        match.updatedAt = Date.now()
        for (const item of items) {
          item.status = 'swapped'
          item.updatedAt = match.updatedAt
        }
      })
    },
    rate(id, stars) {
      return write((state, uid) => {
        const match = state.matches.find((m) => m.id === id && m.userIds.includes(uid))
        const partner = match?.userIds.find((user) => user !== uid)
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
        currentSwap(state, uid, id)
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
