import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction as firestoreRunTransaction,
  setDoc,
  where,
  type Firestore,
  type Transaction,
} from 'firebase/firestore'
import { pairDocId } from './constants'
import type {
  BlockDoc,
  BoxContentDoc,
  ExchangeCodeDoc,
  ItemDoc,
  ItemWantsDoc,
  MediaDoc,
  MessageDoc,
  PairDoc,
  PersonDoc,
  PlazaQuotaDoc,
  PublicPersonDoc,
  RatingDoc,
  ReportDoc,
  RoomDoc,
  RoomImageDoc,
  StepDoc,
  UserPrivateDoc,
} from './types'

export type Tx = {
  now(): number
  randomId(): string

  // People (public + caller's private + bilateral blocks)
  getPerson(id: string): Promise<PersonDoc | null>
  listPeople(): Promise<PersonDoc[]>
  setPerson(person: PersonDoc): Promise<void>
  setBlock(blocker: string, blocked: string): Promise<void>
  deleteBlock(blocker: string, blocked: string): Promise<void>
  listBlockedWith(uid: string): Promise<{ blocker: string; blocked: string }[]>

  // Items (public shell + caller's private exact wants)
  getItem(id: string): Promise<ItemDoc | null>
  listItems(): Promise<ItemDoc[]>
  listItemsByOwner(ownerId: string): Promise<ItemDoc[]>
  listItemsBySwap(swapId: string): Promise<ItemDoc[]>
  setItem(item: ItemDoc): Promise<void>
  setItemStatus(id: string, status: ItemDoc['status'], swapId: string | null, revision: number, updatedAt: number): Promise<void>
  deleteItem(id: string): Promise<void>

  // Box contents (mystery secrets)
  getBox(listingId: string): Promise<BoxContentDoc | null>
  setBox(box: BoxContentDoc): Promise<void>
  unwrapBox(listingId: string, openedBy: string): Promise<void>
  deleteBox(listingId: string): Promise<void>

  // Media & room images (replaces Firebase Storage on Spark)
  getMedia(id: string): Promise<MediaDoc | null>
  setMedia(media: MediaDoc): Promise<void>
  getRoomImage(token: string): Promise<RoomImageDoc | null>
  setRoomImage(img: RoomImageDoc): Promise<void>
  deleteRoomImage(token: string): Promise<void>

  // Pairs / matches
  getPair(id: string): Promise<PairDoc | null>
  findPairByItemKey(itemKey: string): Promise<PairDoc | null>
  listUserPairs(uid: string): Promise<PairDoc[]>
  setPair(pair: PairDoc): Promise<void>

  // Messages
  listMessagesByMatches(matchIds: string[], uid: string): Promise<MessageDoc[]>
  setMessage(msg: MessageDoc): Promise<void>

  // Ratings
  getRating(matchId: string, fromId: string): Promise<RatingDoc | null>
  listRatings(): Promise<RatingDoc[]>
  setRating(rating: RatingDoc): Promise<void>

  // Reports
  setReport(report: ReportDoc): Promise<void>

  // Exchange codes
  getExchangeCode(trade: string, issuer: string): Promise<ExchangeCodeDoc | null>
  setExchangeCode(code: ExchangeCodeDoc): Promise<void>
  deleteExchangeCode(trade: string, issuer: string): Promise<void>
  deleteExchangeCodesByTrade(trade: string, uid: string): Promise<void>

  // Rooms & plaza
  getRoom(code: string): Promise<RoomDoc | null>
  listAccessibleRooms(uid: string): Promise<RoomDoc[]>
  setRoom(room: RoomDoc): Promise<void>
  deleteRoom(code: string): Promise<void>
  getPlazaQuota(actor: string): Promise<PlazaQuotaDoc | null>
  setPlazaQuota(quota: PlazaQuotaDoc): Promise<void>

  // Signals & room steps
  signalCatalog(): Promise<void>
  signalUsers(uids: string[]): Promise<void>
  signalPlaza(uids: string[]): Promise<void>
  setRoomMembers(stream: string, members: string[]): Promise<void>
  deleteRoomStream(stream: string): Promise<void>
  getStep(stream: string, seatId: string): Promise<StepDoc | null>
  listSteps(stream: string): Promise<StepDoc[]>
  deleteSteps(stream: string, seatIds: string[]): Promise<void>
}

export type Store = {
  now(): number
  randomId(): string
  runTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>
  upsertStep(stream: string, seatId: string, step: StepDoc, minGapMs: number): Promise<boolean>
  getStepsSince(stream: string, sinceStamp: number, excludeSeatIds: Set<string>): Promise<StepDoc[]>
}

function clone<T>(value: T): T {
  return value === undefined ? value : structuredClone(value)
}

function stripUndefined<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') return obj
  if (Array.isArray(obj)) return obj.map(stripUndefined) as unknown as T
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v !== undefined) out[k] = stripUndefined(v)
  }
  return out as T
}

function isPermissionDenied(err: unknown): boolean {
  const code = (err as { code?: string })?.code ?? ''
  return code === 'permission-denied' || code.endsWith('/permission-denied')
}

function rid(): string {
  return crypto.randomUUID()
}

type MemoryState = {
  people: Map<string, PersonDoc>
  blocks: Map<string, BlockDoc>
  items: Map<string, ItemDoc>
  boxes: Map<string, BoxContentDoc>
  media: Map<string, MediaDoc>
  roomImages: Map<string, RoomImageDoc>
  pairs: Map<string, PairDoc>
  messages: Map<string, MessageDoc>
  ratings: Map<string, RatingDoc>
  reports: Map<string, ReportDoc>
  codes: Map<string, ExchangeCodeDoc>
  rooms: Map<string, RoomDoc>
  plazaQuota: Map<string, PlazaQuotaDoc>
  signalsCatalog: string
  signalsUsers: Map<string, string>
  signalsPlaza: Map<string, string>
  roomMembers: Map<string, Record<string, boolean>>
  roomSteps: Map<string, Map<string, StepDoc>>
}

export class MemoryStore implements Store {
  private state: MemoryState
  private clock: () => number
  private queue: Promise<unknown> = Promise.resolve()

  constructor(clock: () => number = () => Date.now()) {
    this.clock = clock
    this.state = {
      people: new Map(),
      blocks: new Map(),
      items: new Map(),
      boxes: new Map(),
      media: new Map(),
      roomImages: new Map(),
      pairs: new Map(),
      messages: new Map(),
      ratings: new Map(),
      reports: new Map(),
      codes: new Map(),
      rooms: new Map(),
      plazaQuota: new Map(),
      signalsCatalog: '',
      signalsUsers: new Map(),
      signalsPlaza: new Map(),
      roomMembers: new Map(),
      roomSteps: new Map(),
    }
  }

  now(): number {
    return this.clock()
  }

  randomId(): string {
    return rid()
  }

  inspect(): MemoryState {
    return this.state
  }

  async runTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const work = structuredClone(this.state)
      const tx = this.createTx(work)
      const result = await fn(tx)
      this.state = work
      return result
    }
    const next = this.queue.then(run, run)
    this.queue = next.catch(() => {})
    return next
  }

  async upsertStep(stream: string, seatId: string, step: StepDoc, minGapMs: number): Promise<boolean> {
    let map = this.state.roomSteps.get(stream)
    if (!map) {
      map = new Map()
      this.state.roomSteps.set(stream, map)
    }
    const existing = map.get(seatId)
    if (existing && existing.stamp + minGapMs > step.stamp) return false
    map.set(seatId, clone(step))
    return true
  }

  async getStepsSince(stream: string, sinceStamp: number, excludeSeatIds: Set<string>): Promise<StepDoc[]> {
    const map = this.state.roomSteps.get(stream)
    if (!map) return []
    const out: StepDoc[] = []
    for (const step of map.values()) {
      if (step.stamp > sinceStamp && !excludeSeatIds.has(step.seat)) out.push(clone(step))
    }
    return out
  }

  private createTx(s: MemoryState): Tx {
    const now = () => this.clock()
    return {
      now,
      randomId: rid,
      getPerson: async (id) => clone(s.people.get(id) ?? null),
      listPeople: async () => [...s.people.values()].map(clone),
      setPerson: async (person) => {
        s.people.set(person.id, clone(person))
      },
      setBlock: async (blocker, blocked) => {
        const id = `${blocker}_${blocked}`
        s.blocks.set(id, { id, blocker, blocked })
      },
      deleteBlock: async (blocker, blocked) => {
        s.blocks.delete(`${blocker}_${blocked}`)
      },
      listBlockedWith: async (uid) =>
        [...s.blocks.values()]
          .filter((b) => b.blocker === uid || b.blocked === uid)
          .map((b) => ({ blocker: b.blocker, blocked: b.blocked })),

      getItem: async (id) => clone(s.items.get(id) ?? null),
      listItems: async () => [...s.items.values()].map(clone),
      listItemsByOwner: async (ownerId) =>
        [...s.items.values()].filter((i) => i.ownerId === ownerId).map(clone),
      listItemsBySwap: async (swapId) =>
        [...s.items.values()].filter((i) => i.swapId === swapId).map(clone),
      setItem: async (item) => {
        s.items.set(item.id, clone(item))
      },
      setItemStatus: async (id, status, swapId, revision, updatedAt) => {
        const item = s.items.get(id)
        if (!item) return
        item.status = status
        item.swapId = swapId
        item.revision = revision
        item.updatedAt = updatedAt
      },
      deleteItem: async (id) => {
        s.items.delete(id)
      },

      getBox: async (listingId) => clone(s.boxes.get(listingId) ?? null),
      setBox: async (box) => {
        s.boxes.set(box.listing, clone(box))
      },
      unwrapBox: async (listingId, openedBy) => {
        const box = s.boxes.get(listingId)
        if (box) box.openedBy = openedBy
      },
      deleteBox: async (listingId) => {
        s.boxes.delete(listingId)
      },

      getMedia: async (id) => clone(s.media.get(id) ?? null),
      setMedia: async (media) => {
        s.media.set(media.id, clone(media))
      },
      getRoomImage: async (token) => clone(s.roomImages.get(token) ?? null),
      setRoomImage: async (img) => {
        s.roomImages.set(img.token, clone(img))
      },
      deleteRoomImage: async (token) => {
        s.roomImages.delete(token)
      },

      getPair: async (id) => clone(s.pairs.get(id) ?? null),
      findPairByItemKey: async (key) => {
        for (const p of s.pairs.values()) if (p.itemKey === key) return clone(p)
        return null
      },
      listUserPairs: async (uid) =>
        [...s.pairs.values()].filter((p) => p.userIds.includes(uid)).map(clone),
      setPair: async (pair) => {
        s.pairs.set(pair.id, clone(pair))
      },

      listMessagesByMatches: async (matchIds) => {
        const set = new Set(matchIds)
        return [...s.messages.values()]
          .filter((m) => set.has(m.matchId))
          .sort((a, b) => a.createdAt - b.createdAt)
          .map(clone)
      },
      setMessage: async (msg) => {
        s.messages.set(msg.id, clone(msg))
      },

      getRating: async (matchId, fromId) => clone(s.ratings.get(`${matchId}_${fromId}`) ?? null),
      listRatings: async () => [...s.ratings.values()].map(clone),
      setRating: async (rating) => {
        s.ratings.set(rating.id, clone(rating))
      },

      setReport: async (report) => {
        s.reports.set(report.id, clone(report))
      },

      getExchangeCode: async (trade, issuer) => clone(s.codes.get(`${trade}_${issuer}`) ?? null),
      setExchangeCode: async (code) => {
        s.codes.set(code.id, clone(code))
      },
      deleteExchangeCode: async (trade, issuer) => {
        s.codes.delete(`${trade}_${issuer}`)
      },
      deleteExchangeCodesByTrade: async (trade) => {
        for (const [k, v] of s.codes) if (v.trade === trade) s.codes.delete(k)
      },

      getRoom: async (code) => clone(s.rooms.get(code) ?? null),
      listAccessibleRooms: async (uid) =>
        [...s.rooms.values()].filter((r) => r.listed || r.memberUids.includes(uid)).map(clone),
      setRoom: async (room) => {
        s.rooms.set(room.code, clone(room))
      },
      deleteRoom: async (code) => {
        s.rooms.delete(code)
      },
      getPlazaQuota: async (actor) => clone(s.plazaQuota.get(actor) ?? null),
      setPlazaQuota: async (quota) => {
        s.plazaQuota.set(quota.actor, clone(quota))
      },

      signalCatalog: async () => {
        s.signalsCatalog = rid()
      },
      signalUsers: async (uids) => {
        for (const uid of new Set(uids)) s.signalsUsers.set(uid, rid())
      },
      signalPlaza: async (uids) => {
        for (const uid of new Set(uids)) s.signalsPlaza.set(uid, rid())
      },
      setRoomMembers: async (stream, members) => {
        const map: Record<string, boolean> = {}
        for (const uid of members) map[uid] = true
        s.roomMembers.set(stream, map)
      },
      deleteRoomStream: async (stream) => {
        s.roomMembers.delete(stream)
        s.roomSteps.delete(stream)
      },
      getStep: async (stream, seatId) => clone(s.roomSteps.get(stream)?.get(seatId) ?? null),
      listSteps: async (stream) => [...(s.roomSteps.get(stream)?.values() ?? [])].map(clone),
      deleteSteps: async (stream, seatIds) => {
        const map = s.roomSteps.get(stream)
        if (!map) return
        for (const seatId of seatIds) map.delete(seatId)
      },
    }
  }
}

export class ClientFirestoreStore implements Store {
  constructor(
    private readonly db: Firestore,
    private readonly currentUid: () => string,
  ) {}

  now(): number {
    return Date.now()
  }

  randomId(): string {
    return rid()
  }

  async runTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    // Buffer writes until after all reads inside fn complete (Firestore requires reads before writes).
    return firestoreRunTransaction(this.db, async (ftx) => {
      const writes: (() => void)[] = []
      const tx = this.createTx(ftx, writes)
      const result = await fn(tx)
      for (const apply of writes) apply()
      return result
    })
  }

  async upsertStep(stream: string, seatId: string, step: StepDoc, minGapMs: number): Promise<boolean> {
    const ref = doc(this.db, 'room_steps', stream, 'seats', seatId)
    return firestoreRunTransaction(this.db, async (ftx) => {
      const snap = await ftx.get(ref)
      if (snap.exists()) {
        const prev = snap.data() as StepDoc
        if (prev.stamp + minGapMs > step.stamp) return false
      }
      ftx.set(ref, stripUndefined(step))
      return true
    })
  }

  async getStepsSince(stream: string, sinceStamp: number, excludeSeatIds: Set<string>): Promise<StepDoc[]> {
    const snap = await getDocs(
      query(collection(this.db, 'room_steps', stream, 'seats'), where('stamp', '>', sinceStamp)),
    )
    const out: StepDoc[] = []
    for (const d of snap.docs) {
      const step = d.data() as StepDoc
      if (!excludeSeatIds.has(step.seat)) out.push(step)
    }
    return out
  }

  private emptyPrivate(id: string): UserPrivateDoc {
    return {
      id,
      seen: {},
      saved: [],
      interests: '',
      meetup: '',
      availability: '',
      blocked: [],
      notifyMatches: true,
      notifyMessages: true,
    }
  }

  private combinePerson(pub: PublicPersonDoc, priv?: UserPrivateDoc | null): PersonDoc {
    const p = priv ?? this.emptyPrivate(pub.id)
    return {
      id: pub.id,
      name: pub.name,
      location: pub.location,
      photo: pub.photo,
      isDemo: pub.isDemo,
      seen: p.seen ?? {},
      saved: p.saved ?? [],
      interests: p.interests ?? '',
      meetup: p.meetup ?? '',
      availability: p.availability ?? '',
      blocked: p.blocked ?? [],
      notifyMatches: p.notifyMatches ?? true,
      notifyMessages: p.notifyMessages ?? true,
    }
  }

  private createTx(ftx: Transaction, writes: (() => void)[]): Tx {
    const db = this.db
    const uid = this.currentUid()
    const cache = new Map<string, unknown>()
    const deleted = new Set<string>()

    const getDocTx = async <T>(path: string, ignoreDenied = false): Promise<T | null> => {
      if (deleted.has(path)) return null
      if (cache.has(path)) return clone(cache.get(path) as T | null)
      try {
        const snap = await ftx.get(doc(db, path))
        const val = snap.exists() ? (snap.data() as T) : null
        cache.set(path, val)
        return clone(val)
      } catch (err) {
        if (ignoreDenied && isPermissionDenied(err)) {
          cache.set(path, null)
          return null
        }
        throw err
      }
    }

    const setDocTx = (path: string, data: object): void => {
      const clean = stripUndefined(data)
      deleted.delete(path)
      cache.set(path, clone(clean))
      writes.push(() => ftx.set(doc(db, path), clean))
    }

    const updateDocTx = (path: string, data: Record<string, unknown>): void => {
      const clean = stripUndefined(data)
      writes.push(() => ftx.update(doc(db, path), clean))
    }

    const delDocTx = (path: string): void => {
      deleted.add(path)
      cache.delete(path)
      writes.push(() => ftx.delete(doc(db, path)))
    }

    const mergeInto = <T>(prefix: string, keyOf: (d: T) => string, rows: T[]): T[] => {
      const map = new Map<string, T>()
      for (const r of rows) {
        const k = keyOf(r)
        if (!deleted.has(`${prefix}/${k}`)) map.set(k, r)
      }
      for (const [k, v] of cache) {
        if (k.startsWith(prefix + '/') && !deleted.has(k) && v !== null) {
          const rest = k.slice(prefix.length + 1)
          if (!rest.includes('/')) map.set(rest, clone(v as T))
        }
      }
      return [...map.values()]
    }

    const hydrateItem = async (raw: Omit<ItemDoc, 'wantedItemIds'> & { wantedItemIds?: string[] }): Promise<ItemDoc> => {
      let wantedItemIds: string[] = raw.wantedItemIds ?? []
      if (raw.ownerId === uid) {
        const wantsDoc = await getDocTx<ItemWantsDoc>(`item_wants/${raw.id}`, true)
        wantedItemIds = wantsDoc?.wantedItemIds ?? []
      }
      return {
        ...raw,
        wantedItemIds,
        angles: raw.angles ?? [],
        terms: raw.terms ?? {},
        mystery: raw.mystery ?? null,
        swapId: raw.swapId ?? null,
      }
    }

    return {
      now: () => Date.now(),
      randomId: rid,

      getPerson: async (id) => {
        const pub = await getDocTx<PublicPersonDoc>(`people/${id}`)
        if (!pub) return null
        const priv = id === uid ? await getDocTx<UserPrivateDoc>(`user_private/${id}`, true) : null
        return this.combinePerson(pub, priv)
      },
      listPeople: async () => {
        const snap = await getDocs(collection(db, 'people'))
        const pubs = mergeInto(
          'people',
          (p: PublicPersonDoc) => p.id,
          snap.docs.map((d) => d.data() as PublicPersonDoc),
        )
        const myPriv = uid ? await getDocTx<UserPrivateDoc>(`user_private/${uid}`, true) : null
        return pubs.map((pub) => this.combinePerson(pub, pub.id === uid ? myPriv : null))
      },
      setPerson: async (person) => {
        const pub: PublicPersonDoc = {
          id: person.id,
          name: person.name,
          location: person.location,
          photo: person.photo,
          isDemo: false,
        }
        setDocTx(`people/${person.id}`, pub)
        if (person.id === uid) {
          const priv: UserPrivateDoc = {
            id: person.id,
            seen: person.seen ?? {},
            saved: person.saved ?? [],
            interests: person.interests ?? '',
            meetup: person.meetup ?? '',
            availability: person.availability ?? '',
            blocked: person.blocked ?? [],
            notifyMatches: person.notifyMatches ?? true,
            notifyMessages: person.notifyMessages ?? true,
          }
          setDocTx(`user_private/${person.id}`, priv)
        }
      },
      setBlock: async (blocker, blocked) => {
        const id = `${blocker}_${blocked}`
        setDocTx(`blocks/${id}`, { id, blocker, blocked } satisfies BlockDoc)
      },
      deleteBlock: async (blocker, blocked) => {
        delDocTx(`blocks/${blocker}_${blocked}`)
      },
      listBlockedWith: async (targetUid) => {
        const [asBlocker, asBlocked] = await Promise.all([
          getDocs(query(collection(db, 'blocks'), where('blocker', '==', targetUid))),
          getDocs(query(collection(db, 'blocks'), where('blocked', '==', targetUid))),
        ])
        const map = new Map<string, { blocker: string; blocked: string }>()
        for (const d of [...asBlocker.docs, ...asBlocked.docs]) {
          const b = d.data() as BlockDoc
          map.set(b.id, { blocker: b.blocker, blocked: b.blocked })
        }
        for (const [k, v] of cache) {
          if (k.startsWith('blocks/') && !deleted.has(k) && v) {
            const b = v as BlockDoc
            if (b.blocker === targetUid || b.blocked === targetUid) {
              map.set(b.id, { blocker: b.blocker, blocked: b.blocked })
            }
          }
        }
        for (const k of deleted) {
          if (k.startsWith('blocks/')) map.delete(k.slice('blocks/'.length))
        }
        return [...map.values()]
      },

      getItem: async (id) => {
        const raw = await getDocTx<Omit<ItemDoc, 'wantedItemIds'>>(`items/${id}`)
        if (!raw) return null
        return hydrateItem(raw)
      },
      listItems: async () => {
        const snap = await getDocs(collection(db, 'items'))
        const raws = mergeInto(
          'items',
          (i: Omit<ItemDoc, 'wantedItemIds'>) => i.id,
          snap.docs.map((d) => d.data() as Omit<ItemDoc, 'wantedItemIds'>),
        )
        const myWantsSnap = uid
          ? await getDocs(query(collection(db, 'item_wants'), where('ownerId', '==', uid)))
          : null
        const wantsMap = new Map<string, string[]>()
        if (myWantsSnap) {
          for (const d of myWantsSnap.docs) {
            const w = d.data() as ItemWantsDoc
            wantsMap.set(w.itemId, w.wantedItemIds ?? [])
          }
        }
        for (const [k, v] of cache) {
          if (k.startsWith('item_wants/') && !deleted.has(k) && v) {
            const w = v as ItemWantsDoc
            wantsMap.set(w.itemId, w.wantedItemIds ?? [])
          }
        }
        return raws.map((raw) => ({
          ...raw,
          wantedItemIds: raw.ownerId === uid ? (wantsMap.get(raw.id) ?? []) : [],
          angles: raw.angles ?? [],
          terms: raw.terms ?? {},
          mystery: raw.mystery ?? null,
          swapId: raw.swapId ?? null,
        }))
      },
      listItemsByOwner: async (ownerId) => {
        const snap = await getDocs(query(collection(db, 'items'), where('ownerId', '==', ownerId)))
        const raws = mergeInto(
          'items',
          (i: Omit<ItemDoc, 'wantedItemIds'>) => i.id,
          snap.docs.map((d) => d.data() as Omit<ItemDoc, 'wantedItemIds'>),
        ).filter((i) => i.ownerId === ownerId)
        return Promise.all(raws.map((raw) => hydrateItem(raw)))
      },
      listItemsBySwap: async (swapId) => {
        const snap = await getDocs(query(collection(db, 'items'), where('swapId', '==', swapId)))
        const raws = mergeInto(
          'items',
          (i: Omit<ItemDoc, 'wantedItemIds'>) => i.id,
          snap.docs.map((d) => d.data() as Omit<ItemDoc, 'wantedItemIds'>),
        ).filter((i) => i.swapId === swapId)
        return Promise.all(raws.map((raw) => hydrateItem(raw)))
      },
      setItem: async (item) => {
        const { wantedItemIds, ...publicItem } = item
        setDocTx(`items/${item.id}`, { ...publicItem, isDemo: false })
        if (item.ownerId === uid) {
          setDocTx(`item_wants/${item.id}`, {
            itemId: item.id,
            ownerId: item.ownerId,
            wantedItemIds: wantedItemIds ?? [],
          } satisfies ItemWantsDoc)
        }
      },
      setItemStatus: async (id, status, swapId, revision, updatedAt) => {
        const cached = cache.get(`items/${id}`) as Omit<ItemDoc, 'wantedItemIds'> | undefined
        if (cached) {
          cache.set(`items/${id}`, { ...cached, status, swapId, revision, updatedAt })
        }
        updateDocTx(`items/${id}`, { status, swapId, revision, updatedAt })
      },
      deleteItem: async (id) => {
        delDocTx(`items/${id}`)
        delDocTx(`item_wants/${id}`)
      },

      getBox: (listingId) => getDocTx<BoxContentDoc>(`box_contents/${listingId}`, true),
      setBox: async (box) => setDocTx(`box_contents/${box.listing}`, box),
      unwrapBox: async (listingId, openedBy) => {
        updateDocTx(`box_contents/${listingId}`, { openedBy })
      },
      deleteBox: async (listingId) => delDocTx(`box_contents/${listingId}`),

      getMedia: (id) => getDocTx<MediaDoc>(`media/${id}`, true),
      setMedia: async (media) => setDocTx(`media/${media.id}`, media),
      getRoomImage: (token) => getDocTx<RoomImageDoc>(`room_images/${token}`, true),
      setRoomImage: async (img) => setDocTx(`room_images/${img.token}`, img),
      deleteRoomImage: async (token) => delDocTx(`room_images/${token}`),

      getPair: (id) => getDocTx<PairDoc>(`pairs/${id}`, true),
      findPairByItemKey: async (key) => {
        const detId = pairDocId(key.split(','))
        return getDocTx<PairDoc>(`pairs/${detId}`, true)
      },
      listUserPairs: async (targetUid) => {
        const snap = await getDocs(query(collection(db, 'pairs'), where('userIds', 'array-contains', targetUid)))
        return mergeInto(
          'pairs',
          (p: PairDoc) => p.id,
          snap.docs.map((d) => d.data() as PairDoc),
        ).filter((p) => p.userIds.includes(targetUid))
      },
      setPair: async (pair) => setDocTx(`pairs/${pair.id}`, { ...pair, isDemo: false }),

      listMessagesByMatches: async (matchIds, targetUid) => {
        if (!matchIds.length) return []
        const set = new Set(matchIds)
        const snap = await getDocs(
          query(collection(db, 'messages'), where('participants', 'array-contains', targetUid)),
        )
        return mergeInto(
          'messages',
          (m: MessageDoc) => m.id,
          snap.docs.map((d) => d.data() as MessageDoc),
        )
          .filter((m) => set.has(m.matchId))
          .sort((a, b) => a.createdAt - b.createdAt)
      },
      setMessage: async (msg) => setDocTx(`messages/${msg.id}`, msg),

      getRating: (matchId, fromId) => getDocTx<RatingDoc>(`ratings/${matchId}_${fromId}`),
      listRatings: async () => {
        const snap = await getDocs(collection(db, 'ratings'))
        return mergeInto(
          'ratings',
          (r: RatingDoc) => r.id,
          snap.docs.map((d) => d.data() as RatingDoc),
        )
      },
      setRating: async (rating) => setDocTx(`ratings/${rating.id}`, rating),

      setReport: async (report) => setDocTx(`reports/${report.id}`, report),

      getExchangeCode: (trade, issuer) => getDocTx<ExchangeCodeDoc>(`exchange_codes/${trade}_${issuer}`, true),
      setExchangeCode: async (code) => setDocTx(`exchange_codes/${code.id}`, code),
      deleteExchangeCode: async (trade, issuer) => delDocTx(`exchange_codes/${trade}_${issuer}`),
      deleteExchangeCodesByTrade: async (trade, targetUid) => {
        const [asIssuer, asRecipient] = await Promise.all([
          getDocs(
            query(
              collection(db, 'exchange_codes'),
              where('trade', '==', trade),
              where('issuer', '==', targetUid),
            ),
          ),
          getDocs(
            query(
              collection(db, 'exchange_codes'),
              where('trade', '==', trade),
              where('recipient', '==', targetUid),
            ),
          ),
        ])
        const seen = new Set<string>()
        for (const d of [...asIssuer.docs, ...asRecipient.docs]) {
          if (seen.has(d.id)) continue
          seen.add(d.id)
          delDocTx(`exchange_codes/${d.id}`)
        }
      },

      getRoom: (code) => getDocTx<RoomDoc>(`rooms/${code}`, true),
      listAccessibleRooms: async (targetUid) => {
        const [listedSnap, joinedSnap] = await Promise.all([
          getDocs(query(collection(db, 'rooms'), where('listed', '==', true))),
          getDocs(query(collection(db, 'rooms'), where('memberUids', 'array-contains', targetUid))),
        ])
        const rows = [...listedSnap.docs, ...joinedSnap.docs].map((d) => d.data() as RoomDoc)
        return mergeInto('rooms', (r: RoomDoc) => r.code, rows)
      },
      setRoom: async (room) => setDocTx(`rooms/${room.code}`, room),
      deleteRoom: async (code) => delDocTx(`rooms/${code}`),
      getPlazaQuota: (actor) => getDocTx<PlazaQuotaDoc>(`plaza_quota/${actor}`, true),
      setPlazaQuota: async (quota) => setDocTx(`plaza_quota/${quota.actor}`, quota),

      signalCatalog: async () => setDocTx('signals_catalog/public', { revision: rid() }),
      signalUsers: async (uids) => {
        for (const u of new Set(uids)) setDocTx(`signals_users/${u}`, { revision: rid() })
      },
      signalPlaza: async (uids) => {
        for (const u of new Set(uids)) setDocTx(`signals_plaza/${u}`, { stamp: rid() })
      },
      setRoomMembers: async (stream, members) => {
        const map: Record<string, boolean> = {}
        for (const u of members) map[u] = true
        setDocTx(`room_steps/${stream}`, { members: map })
      },
      deleteRoomStream: async (stream) => {
        const snap = await getDocs(collection(db, 'room_steps', stream, 'seats'))
        for (const d of snap.docs) delDocTx(`room_steps/${stream}/seats/${d.id}`)
        delDocTx(`room_steps/${stream}`)
      },
      getStep: (stream, seatId) => getDocTx<StepDoc>(`room_steps/${stream}/seats/${seatId}`, true),
      listSteps: async (stream) => {
        const snap = await getDocs(collection(db, 'room_steps', stream, 'seats'))
        return mergeInto(
          `room_steps/${stream}/seats`,
          (s: StepDoc) => s.seat,
          snap.docs.map((d) => d.data() as StepDoc),
        )
      },
      deleteSteps: async (stream, seatIds) => {
        for (const seatId of seatIds) delDocTx(`room_steps/${stream}/seats/${seatId}`)
      },
    }
  }
}

export async function uploadMediaDoc(
  db: Firestore,
  ownerId: string,
  kind: MediaDoc['kind'],
  dataUrl: string,
  matchId?: string,
): Promise<string> {
  const id = rid()
  const payload: MediaDoc = stripUndefined({
    id,
    ownerId,
    kind,
    matchId,
    dataUrl,
    createdAt: Date.now(),
  })
  await setDoc(doc(db, 'media', id), payload)
  return `media:${id}`
}

export async function fetchMediaDataUrl(db: Firestore, id: string): Promise<string> {
  const snap = await getDoc(doc(db, 'media', id))
  if (!snap.exists()) return ''
  return (snap.data() as MediaDoc).dataUrl ?? ''
}

export async function deleteMediaDoc(db: Firestore, id: string): Promise<void> {
  await deleteDoc(doc(db, 'media', id))
}
