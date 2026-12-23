import type { TestContext } from 'node:test'
import {
  act as backendAct,
  availability as backendAvailability,
  meet as backendMeet,
  personal as backendPersonal,
  publish as backendPublish,
  snapshot as backendSnapshot,
  unwrap as backendUnwrap,
  wishlist as backendWishlist,
} from '../src/data/backend/marketplace'
import {
  roomAction as backendRoom,
  roomImage as backendRoomImage,
  walk as backendWalk,
  walkers as backendWalkers,
} from '../src/data/backend/plaza'
import { MemoryStore } from '../src/data/backend/store'
import type { Snapshot } from '../src/data/types'

export async function swapDatabase(_t: TestContext) {
  let offsetMs = 0
  const store = new MemoryStore(() => Date.now() + offsetMs)
  const guests = new Set<string>()

  async function person(name: string, kind: 'guest' | 'google' = 'google') {
    const id = crypto.randomUUID()
    if (kind === 'guest') guests.add(id)
    await store.runTransaction(async (tx) => {
      await tx.setPerson({
        id,
        name,
        location: '',
        photo: '',
        notifyMatches: true,
        notifyMessages: true,
        seen: {},
        saved: [],
        interests: '',
        meetup: '',
        availability: '',
        blocked: [],
        isDemo: false,
      })
    })
    return id
  }

  const act = (user: string, op: string, args: Record<string, unknown> = {}) =>
    backendAct(store, user, op, args)

  const publish = (user: string, args: Record<string, unknown>) =>
    backendPublish(store, user, args)

  const save = (user: string, category: string, wants: string[], id?: string) =>
    act(user, 'save', {
      id,
      category,
      name: category,
      wants,
      condition: 'Excellent',
      description: '',
      photo: user + '/items/' + crypto.randomUUID() + '.jpg',
    })

  const view = async (user: string): Promise<Snapshot> =>
    (await backendSnapshot(store, user)) as Snapshot

  const wishlist = (user: string, itemId: string, saving: boolean) =>
    backendWishlist(store, user, itemId, saving)

  const availability = (user: string, listing: string, paused: boolean) =>
    backendAvailability(store, user, listing, paused)

  const unwrap = (user: string, matchId: string) => backendUnwrap(store, user, matchId)

  const meet = (user: string, op: string, args: Record<string, unknown>) =>
    backendMeet(store, user, op, args)

  const personal = (user: string, op: string, args: Record<string, unknown>) =>
    backendPersonal(store, user, op, args)

  const room = (user: string, op: string, args: Record<string, unknown> = {}) =>
    backendRoom(store, user, op, args)

  const walk = (user: string, stream: string, x: number, z: number, heading: number) =>
    backendWalk(store, user, stream, x, z, heading)

  const walkers = (user: string, stream: string, sinceStamp = 0) =>
    backendWalkers(store, user, stream, sinceStamp)

  const roomImage = (user: string, stream: string, stand: string, token: string) =>
    backendRoomImage(store, user, stream, stand, token)

  const completeAll = async (matchId: string, users: string[], itemIds: string[], revision?: number) => {
    let last = 'recorded'
    for (const u of users) {
      last = await meet(u, 'receipt', { id: matchId, items: itemIds, ...(revision ? { revision } : {}) })
    }
    return last
  }

  const advanceMs = (ms: number) => {
    offsetMs += ms
  }

  const fileAllowed = async (user: string, path: string): Promise<boolean> => {
    const parts = path.split('/')
    const owner = parts[0]
    const kind = parts[1]
    if (kind === 'items' || kind === 'profiles') return true
    if (kind === 'mystery') {
      if (owner === user) return true
      return store.runTransaction(async (tx) => {
        const boxes = [...store.inspect().boxes.values()]
        const box = boxes.find((b) => b.photo === path)
        if (!box) return false
        const item = await tx.getItem(box.listing)
        if (!item?.swapId) return false
        const pair = await tx.getPair(item.swapId)
        return (
          pair?.status === 'completed' &&
          pair.userIds.includes(user) &&
          pair.itemIds.includes(item.id) &&
          box.openedBy === user
        )
      })
    }
    if (kind === 'chats') {
      return store.runTransaction(async (tx) => {
        const pair = await tx.getPair(parts[2])
        return !!pair && pair.userIds.includes(user) && pair.userIds.includes(owner)
      })
    }
    return false
  }

  return {
    store,
    guests,
    person,
    act,
    publish,
    save,
    view,
    wishlist,
    availability,
    unwrap,
    meet,
    personal,
    fileAllowed,
    room,
    walk,
    walkers,
    roomImage,
    completeAll,
    advanceMs,
  }
}
