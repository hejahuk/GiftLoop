import {
  CONDITIONS,
  itemKey,
  pairDocId,
  PLAZA_THEMES,
  ROOM_IMAGE_RE,
  sameCity,
} from './constants'
import { AppError } from './errors'
import { recentGesture } from '../../plaza/actions'
import { signalGroup } from './marketplace'
import type { Store, Tx } from './store'
import type {
  ItemDoc,
  PairDoc,
  PlazaTheme,
  RoomDoc,
  RoomPerson,
  RoomResponse,
  RoomSummary,
  ScreenPoint,
  SeatDetails,
  SeatDoc,
  StepDoc,
} from './types'

const ROOM_TTL_MS = 4 * 60 * 60_000
const ONLINE_MS = 45_000
const COUNTDOWN_MS = 6_000
const REVEAL_MS = 3_000

const VALID_ROOM_OPS = new Set([
  'list',
  'create',
  'get',
  'join',
  'offer',
  'pick',
  'ready',
  'kick',
  'leave',
  'start',
  'reset',
  'close',
  'visibility',
  'align',
  'arrange',
])

function activeSeats(room: RoomDoc): SeatDoc[] {
  return Object.values(room.seats)
    .filter((s) => !s.banned)
    .sort((a, b) => a.joined - b.joined || a.plot - b.plot || a.seat.localeCompare(b.seat))
}

function syncMembers(room: RoomDoc): string[] {
  const members = [...new Set(activeSeats(room).map((s) => s.actor))]
  room.memberUids = members
  return members
}

function assignPlot(room: RoomDoc): number {
  const taken = new Set(activeSeats(room).map((s) => s.plot))
  for (let k = 0; k < 100; k++) {
    if (!taken.has(k)) return k
  }
  throw new AppError('This room is full.')
}

function sameRoutes(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a).sort()
  const kb = Object.keys(b).sort()
  if (ka.length !== kb.length) return false
  return ka.every((k, i) => k === kb[i] && a[k] === b[k])
}

function buildBlockedSet(edges: { blocker: string; blocked: string }[], uid: string): Set<string> {
  const hidden = new Set<string>()
  for (const e of edges) {
    if (e.blocker === uid && e.blocked !== uid) hidden.add(e.blocked)
    if (e.blocked === uid && e.blocker !== uid) hidden.add(e.blocker)
  }
  return hidden
}

export function roomRoutes(room: RoomDoc): Record<string, string> {
  const players = activeSeats(room).filter((s) => s.gift !== '')
  const n = players.length
  if (n < 2) return {}

  if (n <= 8) {
    let bestScore = -1
    let bestRoutes: Record<string, string> = {}
    const used = new Set<string>()
    const current: Record<string, string> = {}

    const choices = players.map((p) => {
      const list: { supplier: string; points: number }[] = [{ supplier: p.seat, points: 0 }]
      for (let i = 0; i < p.wants.length; i++) {
        const w = p.wants[i]
        if (players.some((q) => q.seat === w) && w !== p.seat) {
          list.push({ supplier: w, points: 4 - (i + 1) + 32 })
        }
      }
      return list
    })

    const dfs = (pos: number, score: number) => {
      if (pos === n) {
        if (score > bestScore) {
          bestScore = score
          bestRoutes = { ...current }
        }
        return
      }
      for (const c of choices[pos]) {
        if (used.has(c.supplier)) continue
        used.add(c.supplier)
        if (c.supplier !== players[pos].seat) current[players[pos].seat] = c.supplier
        else delete current[players[pos].seat]
        dfs(pos + 1, score + c.points)
        used.delete(c.supplier)
        delete current[players[pos].seat]
      }
    }
    dfs(0, 0)
    return bestRoutes
  }

  const offeringSet = new Set(players.map((p) => p.seat))
  const edges = new Map<string, { dst: string; points: number }[]>()
  for (const p of players) {
    const out: { dst: string; points: number }[] = []
    for (let i = 0; i < p.wants.length; i++) {
      const dst = p.wants[i]
      if (offeringSet.has(dst) && dst !== p.seat) {
        out.push({ dst, points: 4 - (i + 1) })
      }
    }
    if (out.length) edges.set(p.seat, out)
  }

  type HalfPath = { src: string; dst: string; ids: string[]; points: number; len: number }
  const pathsByEndpoints = new Map<string, HalfPath[]>()
  const allPaths: HalfPath[] = []

  const expand = (src: string, cur: string, ids: string[], points: number, len: number) => {
    const outs = edges.get(cur)
    if (!outs) return
    for (const e of outs) {
      const next: HalfPath = { src, dst: e.dst, ids: [...ids, cur], points: points + e.points, len }
      allPaths.push(next)
      const key = `${next.src}|${next.dst}`
      const bucket = pathsByEndpoints.get(key)
      if (bucket) bucket.push(next)
      else pathsByEndpoints.set(key, [next])
      if (len < 4 && !next.ids.includes(e.dst)) {
        expand(src, e.dst, next.ids, next.points, len + 1)
      }
    }
  }
  for (const p of players) {
    if (edges.has(p.seat)) expand(p.seat, p.seat, [], 0, 1)
  }

  type Cycle = { ids: string[]; len: number; points: number; key: string }
  const cycles: Cycle[] = []
  for (const a of allPaths) {
    const opposites = pathsByEndpoints.get(`${a.dst}|${a.src}`)
    if (!opposites) continue
    for (const b of opposites) {
      if (a.len < b.len || a.len > b.len + 1) continue
      const aSet = new Set(a.ids)
      if (b.ids.some((id) => aSet.has(id))) continue
      if (!a.ids.every((id) => a.src <= id)) continue
      if (!b.ids.every((id) => a.src < id)) continue
      const ids = [...a.ids, ...b.ids]
      cycles.push({ ids, len: a.len + b.len, points: a.points + b.points, key: ids.join(',') })
    }
  }

  cycles.sort((x, y) => y.len - x.len || y.points - x.points || x.key.localeCompare(y.key))

  const used = new Set<string>()
  const result: Record<string, string> = {}
  for (const c of cycles) {
    if (c.ids.some((id) => used.has(id))) continue
    for (const id of c.ids) used.add(id)
    for (let i = 0; i < c.ids.length; i++) {
      result[c.ids[i]] = c.ids[(i + 1) % c.ids.length]
    }
    if (used.size === n) break
  }
  return result
}

function fitsTermsForVillage(a: ItemDoc, b: ItemDoc, now: number): boolean {
  const x = a.terms ?? {}
  const y = b.terms ?? {}
  if (x.expires !== undefined && x.expires <= now) return false
  if (x.avoid?.includes(b.category)) return false
  if (x.quality !== undefined) {
    const rb = CONDITIONS.indexOf(
      (b.condition === 'Like New' ? 'Like new' : b.condition) as (typeof CONDITIONS)[number],
    )
    const rq = CONDITIONS.indexOf(x.quality as (typeof CONDITIONS)[number])
    if (rb === -1 || rq === -1 || rb > rq) return false
  }
  if (x.minimum !== undefined && (y.value === undefined || y.value < x.minimum)) return false
  if (x.maximum !== undefined && (y.value === undefined || y.value > x.maximum)) return false
  if (x.local && !sameCity(x.area ?? '', y.area ?? '')) return false
  if (x.when && y.when && x.when !== y.when) return false
  return true
}

async function villageTradeInTx(
  tx: Tx,
  room: RoomDoc,
  whoSeatId: string,
  callerUid: string,
  agree: boolean,
  hiddenIds: Set<string>,
  now: number,
): Promise<void> {
  if (!room.starts || room.starts + REVEAL_MS > now) {
    throw new AppError('Wait for results.')
  }
  let k = whoSeatId
  const ring: SeatDoc[] = []
  const items: ItemDoc[] = []
  const members: string[] = []
  while (true) {
    const seat = room.seats[k]
    if (!seat || seat.banned || !seat.ready || seat.trade || ring.length >= 8 || !seat.details.listing) {
      throw new AppError('Every gift must be an available listing.')
    }
    const item = await tx.getItem(seat.details.listing)
    if (
      !item ||
      item.ownerId !== seat.actor ||
      item.status !== 'active' ||
      item.revision !== seat.details.version ||
      item.mystery !== null
    ) {
      throw new AppError('A listing changed. Start a new round.')
    }
    ring.push(seat)
    items.push(item)
    members.push(seat.actor)
    const next = room.routes[k]
    if (!next) throw new AppError('Every gift must be an available listing.')
    k = next
    if (k === whoSeatId) break
  }

  const n = items.length
  if (n < 2 || members.some((m) => hiddenIds.has(m))) {
    throw new AppError('Exchange unavailable.')
  }

  room.seats[whoSeatId].arrange = agree
  if (ring.some((s) => !room.seats[s.seat].arrange)) return

  for (let i = 0; i < n; i++) {
    if (!fitsTermsForVillage(items[i], items[(i + 1) % n], now)) {
      throw new AppError('These offers do not meet the exchange limits')
    }
  }

  const ids = items.map((i) => i.id)
  let pivot = 0
  for (let i = 1; i < n; i++) {
    if (ids[i] < ids[pivot]) pivot = i
  }
  const rotatedIds = [...ids.slice(pivot), ...ids.slice(0, pivot)]
  const rotatedMembers = [...members.slice(pivot), ...members.slice(0, pivot)]
  const key = itemKey(rotatedIds)
  const detId = pairDocId(rotatedIds)
  let pair: PairDoc | null = await tx.findPairByItemKey(key)
  if (pair) {
    if (
      JSON.stringify(pair.userIds) !== JSON.stringify(rotatedMembers) ||
      (pair.status !== 'pending' && pair.status !== 'cancelled')
    ) {
      throw new AppError('Review existing exchange in Matches.')
    }
    if (pair.status === 'cancelled') {
      pair.status = 'pending'
      pair.accepted = []
      pair.receipts = []
      pair.arrived = []
      pair.verified = []
      pair.meeting = null
      pair.disputed = false
      pair.revision += 1
      await tx.deleteExchangeCodesByTrade(pair.id, callerUid)
    }
    pair.status = 'confirmed'
    pair.accepted = rotatedMembers
    pair.updatedAt = now
    await tx.setPair(pair)
  } else {
    pair = {
      id: detId,
      itemIds: rotatedIds,
      itemKey: key,
      userIds: rotatedMembers,
      status: 'confirmed',
      accepted: rotatedMembers,
      requestedBy: callerUid,
      revision: 1,
      receipts: [],
      arrived: [],
      verified: [],
      disputed: false,
      meeting: null,
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    }
    await tx.setPair(pair)
  }

  for (const item of items) {
    await tx.setItemStatus(item.id, 'reserved', pair.id, item.revision, now)
  }
  const myPairs = await tx.listUserPairs(callerUid)
  const reservedSet = new Set(rotatedIds)
  for (const other of myPairs) {
    if (other.id !== pair.id && other.status === 'pending' && other.itemIds.some((id) => reservedSet.has(id))) {
      other.status = 'cancelled'
      other.accepted = []
      other.updatedAt = now
      await tx.setPair(other)
    }
  }
  for (const s of ring) {
    room.seats[s.seat].trade = pair.id
  }
  await signalGroup(tx, rotatedMembers, true)
}

async function formatRoomResponse(
  tx: Tx,
  room: RoomDoc,
  me: SeatDoc,
  now: number,
  skipSteps = false,
): Promise<RoomResponse> {
  const steps = skipSteps ? [] : await tx.listSteps(room.stream)
  const stepMap = new Map(steps.map((st) => [st.seat, st]))
  const peopleList: RoomPerson[] = []

  for (const s of activeSeats(room)) {
    const owner = await tx.getPerson(s.actor)
    const entry: RoomPerson = {
      id: s.seat,
      name: s.nickname,
      gift: s.gift,
      wants: [...s.wants],
      ready: s.ready,
      online: s.seen > now - ONLINE_MS,
      plot: s.plot,
      arrange: s.arrange,
      ...s.details,
    }
    const st = stepMap.get(s.seat)
    if (st) entry.step = st
    if (s.sharePhoto && owner?.photo) entry.avatarPath = owner.photo
    if (s.actor === me.actor && s.trade) entry.trade = s.trade
    peopleList.push(entry)
  }

  return {
    code: room.code,
    title: room.title,
    listed: room.listed,
    capacity: room.capacity,
    theme: room.theme,
    revision: room.revision,
    plan: room.plan,
    host: room.host,
    me: me.seat,
    from: { ...room.routes },
    time: now,
    start: room.starts,
    expires: room.expires,
    history: room.history,
    stream: room.stream,
    alignment: room.alignment,
    people: peopleList,
  }
}

export async function roomAction(
  store: Store,
  uid: string,
  op: string,
  args: Record<string, unknown> = {},
): Promise<RoomResponse | { rooms: RoomSummary[] } | { left: true } | { joinRequired: true }> {
  if (!uid) throw new AppError('Open a guest tab or use your own account to join a live room.', 'UNAUTHENTICATED')
  return store.runTransaction(async (tx) => {
    const mePerson = await tx.getPerson(uid)
    if (!mePerson) {
      throw new AppError('Open a guest tab or use your own account to join a live room.', 'PERMISSION_DENIED')
    }
    if (!op || !VALID_ROOM_OPS.has(op)) throw new AppError('Unknown room action.')
    const now = tx.now()
    const isVillageV2 = args.village === 2 || args.village === '2'

    // Rate limit mutations (60/min)
    if (op !== 'list' && op !== 'get') {
      const q = await tx.getPlazaQuota(uid)
      const hits = !q || q.since < now - 60_000 ? 1 : q.hits + 1
      const since = !q || q.since < now - 60_000 ? now : q.since
      await tx.setPlazaQuota({ actor: uid, since, hits })
      if (hits > 60) {
        throw new AppError('Too many room changes. Try again in a minute.', 'RESOURCE_EXHAUSTED')
      }
    }

    const blockEdges = await tx.listBlockedWith(uid)
    const hiddenIds = buildBlockedSet(blockEdges, uid)

    if (op === 'list') {
      const allRooms = await tx.listAccessibleRooms(uid)
      const rooms: RoomSummary[] = []
      for (const r of allRooms) {
        if (r.expires <= now) continue
        if (!isVillageV2 && r.capacity > 8) continue
        const seats = activeSeats(r)
        const mySeat = Object.values(r.seats).find((s) => s.actor === uid)
        const joined = !!mySeat && !mySeat.banned
        const hasOnline = seats.some((s) => s.seen > now - ONLINE_MS)
        if (!joined && (!r.listed || r.starts !== null || !hasOnline || mySeat?.banned)) continue
        if (seats.some((s) => hiddenIds.has(s.actor))) continue
        rooms.push({
          code: r.code,
          title: r.title,
          theme: r.theme,
          capacity: r.capacity,
          listed: r.listed,
          joined,
          total: seats.length,
        })
      }
      rooms.sort((a, b) => Number(b.joined) - Number(a.joined))
      return { rooms: rooms.slice(0, 40) }
    }

    const code = typeof args.code === 'string' ? args.code.trim().toUpperCase() : ''
    const nick = typeof args.name === 'string' ? args.name.trim() : ''

    if ((op === 'create' || op === 'join') && (nick.length < 1 || nick.length > 24)) {
      throw new AppError('Enter a display name.')
    }

    let room: RoomDoc | null = null
    let mine: SeatDoc | undefined

    if (op === 'create') {
      const accessible = await tx.listAccessibleRooms(uid)
      let ownedActive = 0
      for (const r of accessible) {
        if (r.expires <= now && r.memberUids.includes(uid)) {
          await tx.deleteRoomStream(r.stream)
          await tx.deleteRoom(r.code)
        } else if (r.expires > now && r.creator === uid) {
          ownedActive += 1
        }
      }
      if (ownedActive >= 5) throw new AppError('Close an existing room first.')
      const title = typeof args.title === 'string' ? args.title.trim() : ''
      const capacity = Number(args.capacity)
      const theme = typeof args.theme === 'string' ? args.theme : ''
      if (title.length < 1 || title.length > 48) throw new AppError('Enter a room title.')
      if (!Number.isInteger(capacity) || capacity < 2 || capacity > 100) {
        throw new AppError('Choose a room size between 2 and 100.')
      }
      if (!PLAZA_THEMES.has(theme)) throw new AppError('Choose a room theme.')

      const newCode = tx.randomId().replace(/-/g, '').slice(0, 8).toUpperCase()
      const seatId = tx.randomId()
      const stream = tx.randomId()
      mine = {
        seat: seatId,
        room: newCode,
        actor: uid,
        nickname: nick,
        gift: '',
        wants: [],
        ready: false,
        banned: false,
        joined: now,
        seen: now,
        plot: 0,
        details: {},
        preview: null,
        sharePhoto: args.sharePhoto === true,
        arrange: false,
        trade: null,
      }
      room = {
        code: newCode,
        title,
        creator: uid,
        host: seatId,
        listed: args.listed === true,
        capacity,
        theme: theme as PlazaTheme,
        created: now,
        expires: now + ROOM_TTL_MS,
        revision: 1,
        plan: 0,
        routes: {},
        starts: null,
        history: [],
        alignment: {},
        stream,
        seats: { [seatId]: mine },
        memberUids: [uid],
      }
      await tx.setRoom(room)
      await tx.setRoomMembers(stream, [uid])
      return formatRoomResponse(tx, room, mine, now, true)
    }

    room = await tx.getRoom(code)
    if (!room || room.expires <= now) {
      throw new AppError('Room unavailable. Check the code or ask your host.')
    }
    if (!isVillageV2 && room.capacity > 8) {
      throw new AppError('Update GiftLoop to enter a larger town.')
    }

    const existingSeat = Object.values(room.seats).find((s) => s.actor === uid)
    if (existingSeat?.banned) throw new AppError('You were removed from this room.')
    mine = existingSeat

    let changed = false
    let replan = false
    let departing = false
    let isNewJoin = false
    const audience = activeSeats(room).map((s) => s.actor)

    if (room.starts === null && mine) {
      const staleSeats: string[] = []
      for (const s of activeSeats(room)) {
        if (!s.details.listing) continue
        const item = await tx.getItem(s.details.listing)
        const expired = item?.terms.expires !== undefined && item.terms.expires <= now
        if (
          !item ||
          item.ownerId !== s.actor ||
          item.status !== 'active' ||
          item.mystery !== null ||
          item.revision !== s.details.version ||
          expired
        ) {
          staleSeats.push(s.seat)
        }
      }
      if (staleSeats.length) {
        const staleSet = new Set(staleSeats)
        for (const sid of staleSeats) {
          const st = room.seats[sid]
          st.details = {}
          st.gift = ''
          st.preview = null
          st.wants = []
        }
        for (const s of Object.values(room.seats)) {
          s.wants = s.wants.filter((w) => !staleSet.has(w))
          s.ready = false
        }
        room.plan += 1
        room.routes = roomRoutes(room)
        room.revision += 1
        syncMembers(room)
        await tx.setRoom(room)
        await tx.signalPlaza(audience.filter((a) => a !== uid))
        if (['start', 'ready', 'offer', 'pick', 'kick'].includes(op)) {
          throw new AppError('A listing changed. Refresh the room.')
        }
      }
    }

    if (!mine) {
      if (op === 'get') {
        if (args.village === 1 || args.village === 2 || args.village === '1' || args.village === '2') {
          return { joinRequired: true }
        }
        throw new AppError('Join this room first.')
      }
      if (op !== 'join') {
        throw new AppError('Room unavailable. Check your invitation.')
      }
      const currentMembers = activeSeats(room).map((s) => s.actor)
      if (currentMembers.some((m) => hiddenIds.has(m))) {
        throw new AppError('This room is unavailable.')
      }
      if (room.starts !== null) {
        throw new AppError('This round has started. Ask for a new round.')
      }
      if (currentMembers.length >= room.capacity) {
        throw new AppError('This room is full.')
      }
      if (activeSeats(room).some((s) => s.nickname.toLowerCase() === nick.toLowerCase())) {
        throw new AppError('That name is taken in this room.')
      }
      const seatId = tx.randomId()
      mine = {
        seat: seatId,
        room: room.code,
        actor: uid,
        nickname: nick,
        gift: '',
        wants: [],
        ready: false,
        banned: false,
        joined: now,
        seen: now,
        plot: assignPlot(room),
        details: {},
        preview: null,
        sharePhoto: args.sharePhoto === true,
        arrange: false,
        trade: null,
      }
      room.seats[seatId] = mine
      audience.push(uid)
      changed = true
      isNewJoin = true
    } else if (op === 'join') {
      mine.seen = now
      syncMembers(room)
      await tx.setRoom(room)
      return formatRoomResponse(tx, room, mine, now)
    }

    mine.seen = now

    const hostSeat = room.seats[room.host]
    if (!hostSeat || hostSeat.banned || hostSeat.seen < now - ONLINE_MS) {
      const replacement = activeSeats(room).sort((a, b) => {
        const aOn = a.seen > now - ONLINE_MS ? 1 : 0
        const bOn = b.seen > now - ONLINE_MS ? 1 : 0
        return bOn - aOn || a.joined - b.joined
      })[0]
      if (replacement && replacement.seat !== room.host) {
        room.host = replacement.seat
        changed = true
      }
    }

    const hostOnlyOps = new Set(['start', 'reset', 'close', 'kick', 'visibility', 'align'])
    if (hostOnlyOps.has(op) && room.host !== mine.seat) {
      throw new AppError('Only the host can do that.', 'PERMISSION_DENIED')
    }
    const planCheckedOps = new Set(['offer', 'pick', 'ready', 'kick', 'start', 'reset'])
    if (planCheckedOps.has(op) && args.plan !== undefined && args.plan !== room.plan) {
      throw new AppError('The offers changed. Review the latest gifts and try again.', 'GL409')
    }
    if (room.starts !== null && ['pick', 'offer', 'ready', 'start', 'kick'].includes(op)) {
      throw new AppError('This round is locked.')
    }
    if (room.starts !== null && now < room.starts + REVEAL_MS && ['reset', 'leave', 'close'].includes(op)) {
      throw new AppError('Wait for the transfer to finish.')
    }

    if (op === 'get') {
      syncMembers(room)
      await tx.setRoom(room)
      return formatRoomResponse(tx, room, mine, now)
    }

    if (op === 'offer') {
      let giftName = typeof args.gift === 'string' ? args.gift.trim() : ''
      let info: SeatDetails = {}
      const oldImageToken = mine.details.image
      let nextImageToken: string | undefined

      if (typeof args.listing === 'string' && args.listing) {
        const item = await tx.getItem(args.listing)
        const expired = item?.terms.expires !== undefined && item.terms.expires <= now
        if (
          !item ||
          item.ownerId !== uid ||
          item.status !== 'active' ||
          item.mystery !== null ||
          item.revision !== args.version ||
          expired
        ) {
          throw new AppError('Choose one of your current, available listings.')
        }
        giftName = item.name.slice(0, 60)
        info = {
          listing: item.id,
          version: item.revision,
          category: item.category,
          condition: item.condition,
          description: item.description,
          ...(item.terms.brand ? { brand: item.terms.brand } : {}),
          ...(item.terms.colour ? { colour: item.terms.colour } : {}),
          ...(item.terms.size ? { size: item.terms.size } : {}),
          wanted: [...item.wants],
        }
      } else if (giftName) {
        if (giftName.length > 60) throw new AppError('Keep gift names under 60 characters.')
        const desc = typeof args.description === 'string' ? args.description.trim() : ''
        const cat = typeof args.category === 'string' ? args.category.trim() : ''
        const brand = typeof args.brand === 'string' ? args.brand.trim() : ''
        const cond = typeof args.condition === 'string' ? args.condition : ''
        if (
          desc.length > 1000 ||
          cat.length > 48 ||
          brand.length > 60 ||
          (cond && !['New', 'Like new', 'Excellent', 'Good', 'Fair'].includes(cond))
        ) {
          throw new AppError('Check gift details.')
        }
        info = {
          ...(cat ? { category: cat } : {}),
          ...(cond ? { condition: cond } : {}),
          ...(desc ? { description: desc } : {}),
          ...(brand ? { brand } : {}),
        }
        if (args.image === 'keep' && oldImageToken) {
          nextImageToken = oldImageToken
          info.image = oldImageToken
        } else if (typeof args.image === 'string' && args.image) {
          if (args.image.length > 90_000 || !ROOM_IMAGE_RE.test(args.image)) {
            throw new AppError('Choose a smaller JPEG photo.')
          }
          nextImageToken = tx.randomId()
          info.image = nextImageToken
          await tx.setRoomImage({
            token: nextImageToken,
            roomCode: room.code,
            ownerId: uid,
            dataUrl: args.image,
          })
        }
      }

      if (oldImageToken && oldImageToken !== nextImageToken) {
        await tx.deleteRoomImage(oldImageToken)
      }

      const prevGift = mine.gift
      const prevDetails = JSON.stringify(mine.details)
      mine.gift = giftName
      mine.details = info
      mine.preview = null
      if (!giftName) {
        mine.wants = []
        for (const s of Object.values(room.seats)) {
          s.wants = s.wants.filter((w) => w !== mine!.seat)
        }
      }
      if (prevGift !== giftName || prevDetails !== JSON.stringify(info)) {
        for (const s of Object.values(room.seats)) {
          s.wants = s.wants.filter((w) => w !== mine!.seat)
        }
        replan = true
      }
    } else if (op === 'pick') {
      if (!mine.gift) throw new AppError('Add your gift first.')
      const rawWants = Array.isArray(args.wants) ? args.wants.map(String) : []
      const picks = [...new Set(rawWants)]
      if (picks.length > 3) throw new AppError('Choose up to three gifts.')
      if (picks.length !== rawWants.length || picks.includes(mine.seat)) {
        throw new AppError('Choose up to three distinct gifts from other participants.')
      }
      for (const id of picks) {
        const target = room.seats[id]
        if (!target || target.banned || !target.gift) {
          throw new AppError('Choose available gifts from other participants.')
        }
      }
      mine.wants = picks
      replan = true
    } else if (op === 'ready') {
      if (!(mine.seat in room.routes)) throw new AppError('Wait for a loop before confirming.')
      mine.ready = args.ready === true
      changed = true
    } else if (op === 'start') {
      const computed = roomRoutes(room)
      if (!Object.keys(room.routes).length || !sameRoutes(room.routes, computed)) {
        throw new AppError('All matched players must be online and confirm first.')
      }
      for (const seatId of Object.keys(room.routes)) {
        const s = room.seats[seatId]
        if (!s || s.banned || !s.ready || s.seen < now - ONLINE_MS) {
          throw new AppError('All matched players must be online and confirm first.')
        }
      }
      room.starts = now + COUNTDOWN_MS
      const results = activeSeats(room)
        .filter((s) => s.seat in room.routes)
        .map((a) => {
          const b = room.seats[room.routes[a.seat]]
          return { name: a.nickname, gift: b.gift, giver: b.nickname }
        })
      room.history = [{ time: room.starts, results }, ...room.history].slice(0, 10)
      changed = true
    } else if (op === 'reset') {
      room.starts = null
      room.alignment = {}
      for (const s of Object.values(room.seats)) {
        if (s.details.image) await tx.deleteRoomImage(s.details.image)
        s.gift = ''
        s.wants = []
        s.details = {}
        s.preview = null
        s.arrange = false
        s.trade = null
      }
      replan = true
    } else if (op === 'visibility') {
      room.listed = args.listed === true
      changed = true
    } else if (op === 'align') {
      if (room.starts !== null) throw new AppError('Only the host can align an open room.')
      const points = args.points
      if (!points || typeof points !== 'object' || Array.isArray(points) || JSON.stringify(points).length > 1900) {
        throw new AppError('Scan the current screens again.')
      }
      const next: Record<string, ScreenPoint> = {}
      for (const [seatId, val] of Object.entries(points as Record<string, unknown>)) {
        const s = room.seats[seatId]
        if (!s || s.banned || !val || typeof val !== 'object') {
          throw new AppError('Scan the current screens again.')
        }
        const pt = val as Record<string, unknown>
        if (
          typeof pt.x !== 'number' ||
          pt.x < 0 ||
          pt.x > 1 ||
          typeof pt.y !== 'number' ||
          pt.y < 0 ||
          pt.y > 1 ||
          typeof pt.angle !== 'number' ||
          Math.abs(pt.angle) > 3.142
        ) {
          throw new AppError('Scan the current screens again.')
        }
        next[seatId] = { x: pt.x, y: pt.y, angle: pt.angle }
      }
      room.alignment = next
      changed = true
    } else if (op === 'arrange') {
      if (args.round !== room.starts || args.plan !== room.plan) {
        throw new AppError('Check the latest results.')
      }
      await villageTradeInTx(tx, room, mine.seat, uid, args.agree === true, hiddenIds, now)
      changed = true
    } else if (op === 'leave' || op === 'kick' || op === 'close') {
      const victimId = op === 'kick' ? (typeof args.seat === 'string' ? args.seat : '') : mine.seat
      const victim = victimId ? room.seats[victimId] : undefined
      if (op === 'kick' && (!victim || victim.banned || victim.seat === mine.seat)) {
        throw new AppError('Select a different participant.')
      }
      if (victim?.details.image) await tx.deleteRoomImage(victim.details.image)
      if (op === 'kick' && victim) {
        victim.banned = true
        victim.ready = false
        victim.gift = ''
        victim.wants = []
        victim.details = {}
        victim.preview = null
        victim.arrange = false
        victim.trade = null
        room.alignment = {}
        await tx.deleteSteps(room.stream, [victim.seat])
      } else if (op === 'leave' && victim) {
        delete room.seats[victim.seat]
        await tx.deleteSteps(room.stream, [victim.seat])
        departing = true
      }

      if (op === 'close' || activeSeats(room).length === 0) {
        await tx.deleteRoomStream(room.stream)
        await tx.deleteRoom(room.code)
        await tx.signalPlaza(audience.filter((a) => a !== uid))
        return { left: true }
      }

      if (victimId === room.host) {
        const nextHost = activeSeats(room).sort((a, b) => {
          const aOn = a.seen > now - ONLINE_MS ? 1 : 0
          const bOn = b.seen > now - ONLINE_MS ? 1 : 0
          return bOn - aOn || a.joined - b.joined
        })[0]
        if (nextHost) room.host = nextHost.seat
      }
      for (const s of Object.values(room.seats)) {
        s.wants = s.wants.filter((w) => w !== victimId)
      }
      if (room.starts === null) replan = true
      changed = true
    }

    if (replan) {
      room.routes = roomRoutes(room)
      room.plan += 1
      for (const s of Object.values(room.seats)) s.ready = false
      changed = true
    }

    if (changed) {
      room.revision += 1
      const members = syncMembers(room)
      await tx.setRoom(room)
      await tx.setRoomMembers(room.stream, members)
      await tx.signalPlaza(audience.filter((a) => a !== uid))
    }

    if (departing) return { left: true }
    return formatRoomResponse(tx, room, mine, now, isNewJoin)
  })
}

async function findRoomByStream(tx: Tx, uid: string, stream: string): Promise<RoomDoc | null> {
  const rooms = await tx.listAccessibleRooms(uid)
  return rooms.find((r) => r.stream === stream) ?? null
}

export async function walk(
  store: Store,
  uid: string,
  stream: string,
  x: number,
  z: number,
  heading: number,
  gesture?: StepDoc['gesture'],
): Promise<boolean> {
  if (!uid || !stream) throw new AppError('Room unavailable')
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(z) ||
    !Number.isFinite(heading) ||
    Math.abs(x) > 36 ||
    Math.abs(z) > 32 ||
    Math.abs(heading) > 3.142
  ) {
    throw new AppError('Invalid position')
  }
  const authInfo = await store.runTransaction(async (tx) => {
    const [room, blockEdges] = await Promise.all([
      findRoomByStream(tx, uid, stream),
      tx.listBlockedWith(uid),
    ])
    if (!room || room.expires <= tx.now()) return null
    const seats = activeSeats(room)
    const seat = seats.find((s) => s.actor === uid)
    if (!seat) return null
    const hiddenIds = buildBlockedSet(blockEdges, uid)
    if (seats.some((s) => hiddenIds.has(s.actor))) return null
    return { seatId: seat.seat, roomCode: room.code, gap: seats.length > 8 ? 400 : 140 }
  })
  if (!authInfo) throw new AppError('Room unavailable')
  const stamp = store.now()
  const action = recentGesture(gesture, stamp)
  const step: StepDoc = {
    ...(action && { gesture: action }),
    seat: authInfo.seatId,
    stream,
    roomCode: authInfo.roomCode,
    actor: uid,
    x,
    z,
    heading,
    stamp,
  }
  return store.upsertStep(stream, authInfo.seatId, step, authInfo.gap)
}

export async function walkers(
  store: Store,
  uid: string,
  stream: string,
  sinceStamp = 0,
): Promise<StepDoc[]> {
  if (!uid || !stream) throw new AppError('Room unavailable')
  const excludeSeats = await store.runTransaction(async (tx) => {
    const room = await findRoomByStream(tx, uid, stream)
    if (!room || room.expires <= tx.now()) throw new AppError('Room unavailable')
    const seats = activeSeats(room)
    const me = seats.find((s) => s.actor === uid)
    if (!me) throw new AppError('Room unavailable')
    const blockEdges = await tx.listBlockedWith(uid)
    const hiddenIds = buildBlockedSet(blockEdges, uid)
    if (seats.some((s) => hiddenIds.has(s.actor))) throw new AppError('Room unavailable')
    const excluded = new Set<string>()
    for (const s of Object.values(room.seats)) {
      if (s.actor === uid || s.banned) excluded.add(s.seat)
    }
    return excluded
  })
  return store.getStepsSince(stream, sinceStamp, excludeSeats)
}

export async function roomImage(
  store: Store,
  uid: string,
  stream: string,
  stand: string,
  token: string,
): Promise<string | null> {
  if (!uid || !stream || !stand || !token) return null
  return store.runTransaction(async (tx) => {
    const room = await findRoomByStream(tx, uid, stream)
    if (!room || room.expires <= tx.now()) return null
    const seats = activeSeats(room)
    if (!seats.some((s) => s.actor === uid)) return null
    const blockEdges = await tx.listBlockedWith(uid)
    const hiddenIds = buildBlockedSet(blockEdges, uid)
    if (seats.some((s) => hiddenIds.has(s.actor))) return null
    const target = room.seats[stand]
    if (!target || target.banned || target.details.image !== token) return null
    const img = await tx.getRoomImage(token)
    return img?.dataUrl ?? null
  })
}
