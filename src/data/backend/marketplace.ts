import {
  CATEGORY_SET,
  fits,
  GENERAL_PHOTO_RE,
  haveTags,
  isMediaRef,
  isValidItemPhoto,
  isValidMysteryPhoto,
  isValidPhotoForUser,
  isValidProfilePhoto,
  itemKey,
  mediaIdFromRef,
  pairDocId,
  VALID_ITEM_CONDITIONS,
  validateTerms,
  VALUE_BAND_SET,
} from './constants'
import { AppError } from './errors'
import type { Store, Tx } from './store'
import type {
  BoxContentDoc,
  ItemDoc,
  MessageDoc,
  PairDoc,
  PersonDoc,
  SnapshotListing,
  SnapshotMatch,
  SnapshotProfile,
  SnapshotResult,
} from './types'

async function requirePerson(tx: Tx, uid: string): Promise<PersonDoc> {
  if (!uid) throw new AppError('Sign in first', 'UNAUTHENTICATED')
  const person = await tx.getPerson(uid)
  if (!person) throw new AppError('Missing profile', 'FAILED_PRECONDITION')
  return person
}

function buildBlockedSet(edges: { blocker: string; blocked: string }[], uid: string): Set<string> {
  const hidden = new Set<string>()
  for (const e of edges) {
    if (e.blocker === uid && e.blocked !== uid) hidden.add(e.blocked)
    if (e.blocked === uid && e.blocker !== uid) hidden.add(e.blocker)
  }
  return hidden
}

export async function signalGroup(tx: Tx, members: string[], broadcast: boolean): Promise<void> {
  if (broadcast) await tx.signalCatalog()
  if (members.length > 0) await tx.signalUsers(members)
}

async function cancelPendingForItem(
  tx: Tx,
  uid: string,
  itemId: string,
  now: number,
): Promise<void> {
  const pairs = await tx.listUserPairs(uid)
  for (const pair of pairs) {
    if (pair.status === 'pending' && pair.itemIds.includes(itemId)) {
      pair.status = 'cancelled'
      pair.accepted = []
      pair.updatedAt = now
      await tx.setPair(pair)
    }
  }
}

function resetPairForPending(pair: PairDoc): void {
  pair.receipts = []
  pair.arrived = []
  pair.meeting = null
  pair.verified = []
  pair.disputed = false
  pair.revision += 1
}

function pairFitsTerms(items: ItemDoc[], userIds: string[], now: number): boolean {
  const n = items.length
  if (n === userIds.length) {
    for (let k = 0; k < n; k++) {
      if (!fits(items[k], items[(k + 1) % n], now)) return false
    }
    return true
  }
  for (const a of items) {
    for (const b of items) {
      if (a.ownerId !== b.ownerId && !fits(a, b, now)) return false
    }
  }
  return true
}

function pairBoxGuard(items: ItemDoc[]): boolean {
  if (!items.some((i) => i.mystery !== null)) return true
  if (items.length !== 2) return false
  const [a, b] = items
  return (
    a.mystery !== null &&
    b.mystery !== null &&
    a.mystery === b.mystery &&
    b.wants.includes(a.category) &&
    a.wants.includes(b.category)
  )
}

function canonicalTwo(a: ItemDoc, b: ItemDoc): { id: string; itemIds: string[]; userIds: string[]; key: string } {
  const [first, second] = a.id < b.id ? [a, b] : [b, a]
  const itemIds = [first.id, second.id]
  return {
    id: pairDocId(itemIds),
    itemIds,
    userIds: [first.ownerId, second.ownerId],
    key: itemKey(itemIds),
  }
}

async function expireStaleOwnItems(tx: Tx, uid: string, now: number): Promise<void> {
  const myItems = await tx.listItemsByOwner(uid)
  const expiredIds: string[] = []
  for (const item of myItems) {
    if (item.status === 'active' && item.terms.expires !== undefined && item.terms.expires <= now) {
      item.status = 'paused'
      item.revision += 1
      item.updatedAt = now
      await tx.setItem(item)
      expiredIds.push(item.id)
    }
  }
  if (!expiredIds.length) return
  const pairs = await tx.listUserPairs(uid)
  const expSet = new Set(expiredIds)
  for (const pair of pairs) {
    if (pair.status === 'pending' && pair.itemIds.some((id) => expSet.has(id))) {
      pair.status = 'cancelled'
      pair.accepted = []
      pair.updatedAt = now
      await tx.setPair(pair)
    }
  }
}

export async function snapshot(store: Store, uid: string): Promise<SnapshotResult> {
  if (!uid) throw new AppError('Sign in first', 'UNAUTHENTICATED')
  return store.runTransaction(async (tx) => {
    const me = await tx.getPerson(uid)
    if (!me) throw new AppError('Missing profile', 'FAILED_PRECONDITION')
    const now = tx.now()

    await expireStaleOwnItems(tx, uid, now)

    const [allPeople, allItems, minePairs, blockEdges, allRatings] = await Promise.all([
      tx.listPeople(),
      tx.listItems(),
      tx.listUserPairs(uid),
      tx.listBlockedWith(uid),
      tx.listRatings(),
    ])

    const peopleMap = new Map(allPeople.map((p) => [p.id, p]))
    const pairsById = new Map(minePairs.map((p) => [p.id, p]))
    const hiddenIds = buildBlockedSet(blockEdges, uid)

    const mineIds = new Set(minePairs.map((p) => p.id))
    const mineItemIds = new Set(minePairs.flatMap((p) => p.itemIds))
    const mineMemberIds = new Set(minePairs.flatMap((p) => p.userIds))

    // Remove unavailable saved items from caller's view
    const activeItemIds = new Set(allItems.filter((i) => i.status === 'active').map((i) => i.id))
    const cleanSaved = me.saved.filter((id) => activeItemIds.has(id))

    const visibleItems = allItems.filter((i) => {
      if (i.status === 'deleted') return false
      const baseVisible = i.status === 'active' || i.ownerId === uid || mineItemIds.has(i.id)
      if (!baseVisible) return false
      if (i.status === 'active' && hiddenIds.has(i.ownerId)) return false
      return true
    })

    // Only attempt to read box_contents for own mystery items or completed swaps (rules-safe).
    const boxesById = new Map<string, BoxContentDoc>()
    await Promise.all(
      visibleItems
        .filter((i) => i.mystery !== null)
        .map(async (i) => {
          const canTry =
            i.ownerId === uid ||
            (i.swapId !== null && pairsById.get(i.swapId)?.status === 'completed')
          if (!canTry) return
          const box = await tx.getBox(i.id)
          if (box) boxesById.set(i.id, box)
        }),
    )

    const visibleOwnerIds = new Set(visibleItems.map((i) => i.ownerId))
    const ratingStats = new Map<string, { count: number; total: number }>()
    for (const r of allRatings) {
      const prev = ratingStats.get(r.toId) ?? { count: 0, total: 0 }
      prev.count += 1
      prev.total += r.stars
      ratingStats.set(r.toId, prev)
    }

    const profiles: SnapshotProfile[] = []
    for (const p of allPeople) {
      const relevant = p.id === uid || visibleOwnerIds.has(p.id) || mineMemberIds.has(p.id)
      if (!relevant) continue
      if (p.id !== uid && hiddenIds.has(p.id) && !mineMemberIds.has(p.id)) continue
      const stats = ratingStats.get(p.id) ?? { count: 0, total: 0 }
      if (p.id === uid) {
        profiles.push({
          id: p.id,
          name: p.name,
          photo: p.photo,
          location: p.location,
          interests: p.interests,
          availability: p.availability,
          meetup: p.meetup,
          blocked: p.blocked,
          saved: cleanSaved,
          notifyMatches: p.notifyMatches,
          notifyMessages: p.notifyMessages,
          ratingCount: stats.count,
          ratingTotal: stats.total,
        })
      } else {
        profiles.push({
          id: p.id,
          name: p.name,
          photo: p.photo,
          location: p.location,
          ratingCount: stats.count,
          ratingTotal: stats.total,
        })
      }
    }

    const listings: SnapshotListing[] = visibleItems.map((i) => {
      const box = boxesById.get(i.id)
      const pair = i.swapId ? pairsById.get(i.swapId) : undefined
      const revealBox =
        i.mystery !== null &&
        !!box &&
        (i.ownerId === uid ||
          (!!pair && pair.status === 'completed' && pair.userIds.includes(uid) && box.openedBy === uid))

      const base: SnapshotListing = {
        id: i.id,
        ownerId: i.ownerId,
        name: revealBox && box ? box.name : i.name,
        description: revealBox && box ? box.description : i.description,
        condition: i.condition,
        category: i.category,
        wants: [...i.wants],
        photo: revealBox && box ? box.photo : i.photo,
        angles: [...(i.angles ?? [])],
        mystery: i.mystery,
        terms: { ...(i.terms ?? {}) },
        status: i.status,
        revision: i.revision,
        createdAt: i.createdAt,
        updatedAt: i.updatedAt,
        haveTags: haveTags(i.category),
        wantTags: i.wants.map((w) => w.toLowerCase()),
      }
      if (i.ownerId === uid) {
        base.wantedItemIds = [...i.wantedItemIds]
        base.swapId = i.swapId
      } else if (i.swapId && mineIds.has(i.swapId)) {
        base.swapId = i.swapId
      }
      return base
    })

    const itemsById = new Map(allItems.map((i) => [i.id, i]))
    const matches: SnapshotMatch[] = minePairs.map((m) => {
      const openedBy: string[] = []
      if (m.status === 'completed') {
        for (const itemId of m.itemIds) {
          const box = boxesById.get(itemId)
          if (box?.openedBy && !openedBy.includes(box.openedBy)) {
            openedBy.push(box.openedBy)
          }
        }
      }
      const itemUnavailable =
        m.status === 'pending' &&
        m.itemIds.some((id) => itemsById.get(id)?.status !== 'active')
      return {
        id: m.id,
        itemIds: [...m.itemIds],
        userIds: [...m.userIds],
        status: itemUnavailable ? 'cancelled' : m.status,
        accepted: itemUnavailable ? [] : [...m.accepted],
        requestedBy: m.requestedBy,
        revision: m.revision,
        receipts: [...m.receipts],
        arrived: [...m.arrived],
        verified: [...m.verified],
        disputed: m.disputed,
        meeting: m.meeting ? { ...m.meeting } : null,
        openedBy: openedBy.length ? openedBy : undefined,
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
      }
    })

    const messages: MessageDoc[] = await tx.listMessagesByMatches([...mineIds], uid)
    const ratings = allRatings
      .filter((r) => r.fromId === uid && mineIds.has(r.matchId))
      .map((r) => ({ matchId: r.matchId, fromId: r.fromId, toId: r.toId, stars: r.stars }))

    const blockedMembers = me.blocked
      .map((id) => peopleMap.get(id))
      .filter((p): p is PersonDoc => !!p)
      .map((p) => ({ id: p.id, name: p.name }))

    return {
      uid,
      seen: { ...me.seen },
      demoUsername: null,
      demoReady: false,
      blockedMembers,
      profiles,
      listings,
      matches,
      messages,
      ratings,
    }
  })
}

async function runMatchDiscovery(
  tx: Tx,
  own: ItemDoc,
  previousIds: string[],
  op: 'save' | 'request',
  targetId: string | null,
  hiddenIds: Set<string>,
  now: number,
): Promise<string | null> {
  const catalogItems = await tx.listItems()
  let lastPairId: string | null = null
  const prevSet = new Set(previousIds)
  const ownExactSet = new Set(own.wantedItemIds)

  for (const other of catalogItems) {
    if (other.status !== 'active' || other.ownerId === own.ownerId) continue
    if (other.mystery !== null || own.mystery !== null) continue
    const qualifies =
      op === 'request'
        ? other.id === targetId
        : ownExactSet.has(other.id) ||
          (own.wants.includes(other.category) && other.wants.includes(own.category))
    if (!qualifies) continue

    const canonical = canonicalTwo(own, other)
    const itemsInOrder = canonical.itemIds[0] === own.id ? [own, other] : [other, own]

    const newlyRequested = ownExactSet.has(other.id) && !prevSet.has(other.id)
    const requestedBy: string | null = op === 'request' || ownExactSet.has(other.id) ? own.ownerId : null

    const isBlocked = hiddenIds.has(other.ownerId)
    const termsOk = pairFitsTerms(itemsInOrder, canonical.userIds, now)
    const boxOk = pairBoxGuard(itemsInOrder)

    if (!boxOk) continue
    if (isBlocked) {
      if (requestedBy === null) continue
      throw new AppError('This exchange is unavailable')
    }
    if (!termsOk) {
      if (requestedBy === null) continue
      throw new AppError('These offers do not meet the exchange limits')
    }

    const existing = await tx.findPairByItemKey(canonical.key)
    if (!existing) {
      const pair: PairDoc = {
        id: canonical.id,
        itemIds: canonical.itemIds,
        itemKey: canonical.key,
        userIds: canonical.userIds,
        status: 'pending',
        accepted: [],
        requestedBy,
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
      lastPairId = pair.id
    } else {
      const canReopen =
        existing.status === 'pending' ||
        existing.status === 'cancelled' ||
        (existing.status === 'declined' &&
          (op === 'request' || newlyRequested || existing.requestedBy === null))
      if (!canReopen) continue

      const wasPending = existing.status === 'pending'
      const nextRequestedBy = wasPending && existing.requestedBy !== null ? existing.requestedBy : requestedBy

      if (!wasPending) {
        existing.status = 'pending'
        existing.accepted = []
        existing.createdAt = now
        resetPairForPending(existing)
        await tx.deleteExchangeCodesByTrade(existing.id, own.ownerId)
      }
      existing.requestedBy = nextRequestedBy
      existing.updatedAt = wasPending && existing.requestedBy !== null ? existing.updatedAt : now
      await tx.setPair(existing)
      lastPairId = existing.id
    }
  }
  return lastPairId
}

export async function actInTx(
  tx: Tx,
  actor: string,
  op: string,
  args: Record<string, unknown> = {},
): Promise<string> {
  if (!actor) throw new AppError('Sign in first', 'UNAUTHENTICATED')
  const now = tx.now()

  if (op === 'init') {
    const existing = await tx.getPerson(actor)
    if (!existing) {
      const rawName = typeof args.name === 'string' ? args.name.trim().slice(0, 100) : ''
      await tx.setPerson({
        id: actor,
        name: rawName || 'GiftLoop member',
        location: '',
        photo: '',
        notifyMessages: true,
        notifyMatches: true,
        seen: {},
        saved: [],
        interests: '',
        meetup: '',
        availability: '',
        blocked: [],
        isDemo: false,
      })
    }
    return actor
  }

  const me = await requirePerson(tx, actor)
  const k = typeof args.id === 'string' && args.id ? args.id : null
  const photo = typeof args.photo === 'string' ? args.photo : ''

  // Mystery box exclusion on restricted ops
  if (op === 'bundle' || op === 'loop' || op === 'request' || op === 'save' || op === 'counter') {
    const checkIds = new Set<string>()
    if (k) checkIds.add(k)
    if (typeof args.targetId === 'string' && args.targetId) checkIds.add(args.targetId)
    if (typeof args.offerId === 'string' && args.offerId) checkIds.add(args.offerId)
    if (Array.isArray(args.itemIds)) for (const id of args.itemIds) if (typeof id === 'string') checkIds.add(id)
    if (Array.isArray(args.wantedItemIds))
      for (const id of args.wantedItemIds) if (typeof id === 'string') checkIds.add(id)
    for (const id of checkIds) {
      const item = await tx.getItem(id)
      if (item?.mystery !== null && item?.mystery !== undefined) {
        throw new AppError('Mystery boxes only swap through automatic matching')
      }
    }
    if ((op === 'counter' || op === 'bundle') && k) {
      const pair = await tx.getPair(k)
      if (pair) {
        for (const id of pair.itemIds) {
          const item = await tx.getItem(id)
          if (item?.mystery !== null && item?.mystery !== undefined) {
            throw new AppError('Mystery boxes only swap through automatic matching')
          }
        }
      }
    }
  }

  const blockEdges = await tx.listBlockedWith(actor)
  const hiddenIds = buildBlockedSet(blockEdges, actor)

  // ── Profile ─────────────────────────────────────────────────────────────
  if (op === 'profile') {
    if (photo && !isValidProfilePhoto(actor, photo)) {
      throw new AppError('Invalid profile photo')
    }
    if (typeof args.name === 'string') {
      const trimmed = args.name.trim()
      if (!trimmed || trimmed.length > 100) throw new AppError('Enter a valid display name')
      me.name = trimmed
    }
    if (typeof args.location === 'string') {
      if (args.location.length > 140) throw new AppError('Location is too long')
      me.location = args.location
    }
    if (args.photo !== undefined) {
      me.photo = photo
    }
    if (typeof args.notifyMessages === 'boolean') me.notifyMessages = args.notifyMessages
    if (typeof args.notifyMatches === 'boolean') me.notifyMatches = args.notifyMatches
    await tx.setPerson(me)
    await signalGroup(tx, [actor], true)
    return k ?? actor
  }

  // ── Read receipt ────────────────────────────────────────────────────────
  if (op === 'read') {
    const key = typeof args.key === 'string' ? args.key : ''
    if (key === 'alerts') {
      me.seen[key] = now
      await tx.setPerson(me)
    } else if (key) {
      const pair = await tx.getPair(key)
      if (pair && pair.userIds.includes(actor)) {
        me.seen[key] = now
        await tx.setPerson(me)
      }
    }
    return actor
  }

  // ── Save / Delete / Request ─────────────────────────────────────────────
  if (op === 'save' || op === 'delete' || op === 'request') {
    let own: ItemDoc | null = null
    let previousIds: string[] = []
    let itemId = k

    if (itemId) {
      own = await tx.getItem(itemId)
      if (!own || own.ownerId !== actor || own.status !== 'active') {
        throw new AppError('Listing unavailable')
      }
      previousIds = [...own.wantedItemIds]
      if (op !== 'request') {
        await cancelPendingForItem(tx, actor, itemId, now)
      }
    } else if (op !== 'save') {
      throw new AppError('Missing item')
    } else {
      itemId = tx.randomId()
    }

    if (op === 'delete') {
      own!.status = 'deleted'
      own!.updatedAt = now
      await tx.setItem(own!)
      await signalGroup(tx, [actor], true)
      return itemId
    }

    let targetId: string | null = null
    if (op === 'request') {
      targetId = typeof args.targetId === 'string' ? args.targetId : null
      if (!targetId) throw new AppError('Choose an active listing from another member')
      const target = await tx.getItem(targetId)
      if (!target || target.status !== 'active' || target.ownerId === actor) {
        throw new AppError('Choose an active listing from another member')
      }
      if (!previousIds.includes(targetId)) {
        if (previousIds.length >= 64) throw new AppError('Choose fewer wanted items')
        own!.wantedItemIds = [...previousIds, targetId]
        own!.updatedAt = now
        await tx.setItem(own!)
      }
    } else {
      const name = typeof args.name === 'string' ? args.name : ''
      const description = typeof args.description === 'string' ? args.description : ''
      const condition = typeof args.condition === 'string' ? args.condition : ''
      const category = typeof args.category === 'string' ? args.category : ''
      const rawWants = Array.isArray(args.wants) ? args.wants : []
      const wants: string[] = []
      for (const w of rawWants) {
        if (typeof w !== 'string') throw new AppError('Invalid listing')
        if (!wants.includes(w)) wants.push(w)
      }
      if (
        !name.trim() ||
        name.trim().length > 100 ||
        description.length > 3000 ||
        !VALID_ITEM_CONDITIONS.has(condition) ||
        !isValidItemPhoto(actor, photo) ||
        !CATEGORY_SET.has(category) ||
        wants.length > 64 ||
        wants.some((w) => !CATEGORY_SET.has(w))
      ) {
        throw new AppError('Invalid listing')
      }

      let exactIds = [...previousIds]
      if (args.wantedItemIds !== undefined) {
        const rawExact = Array.isArray(args.wantedItemIds) ? args.wantedItemIds : []
        exactIds = [...new Set(rawExact.map(String))]
        if (exactIds.length > 64) throw new AppError('Choose active listings from other members')
        for (const eid of exactIds) {
          const item = await tx.getItem(eid)
          if (!item || item.status !== 'active' || item.ownerId === actor) {
            throw new AppError('Choose active listings from other members')
          }
        }
      }
      if (wants.length + exactIds.length === 0) {
        throw new AppError('Choose at least one wanted item')
      }

      const termsOverride = args._terms as ItemDoc['terms'] | undefined
      if (own) {
        const materialChanged =
          own.name !== name ||
          own.description !== description ||
          own.category !== category ||
          own.condition !== condition ||
          own.photo !== photo ||
          JSON.stringify(own.wants) !== JSON.stringify(wants)
        own.name = name
        own.description = description
        own.condition = condition
        own.category = category
        own.wants = wants
        own.wantedItemIds = exactIds
        own.photo = photo
        if (termsOverride !== undefined) own.terms = termsOverride
        if (materialChanged) own.revision += 1
        own.updatedAt = now
      } else {
        own = {
          id: itemId,
          ownerId: actor,
          name,
          description,
          condition,
          category,
          wants,
          wantedItemIds: exactIds,
          photo,
          angles: [],
          mystery: null,
          terms: termsOverride ?? {},
          status: 'active',
          swapId: null,
          revision: 1,
          isDemo: false,
          createdAt: now,
          updatedAt: now,
        }
      }
      await tx.setItem(own)
    }

    const pairId = await runMatchDiscovery(tx, own!, previousIds, op, targetId, hiddenIds, now)
    if (op === 'request') {
      if (!pairId) throw new AppError('Request unavailable')
      itemId = pairId
    }

    const members = new Set<string>([actor])
    const myPairs = await tx.listUserPairs(actor)
    for (const p of myPairs) {
      if (p.updatedAt === now || p.itemIds.includes(own!.id)) {
        for (const uid of p.userIds) members.add(uid)
      }
    }
    await signalGroup(tx, [...members], op === 'save')
    return itemId
  }

  // ── Counter offer ───────────────────────────────────────────────────────
  if (op === 'counter') {
    if (!k) throw new AppError('Match unavailable')
    const current = await tx.getPair(k)
    if (!current || current.status !== 'pending' || current.userIds.length !== 2 || !current.userIds.includes(actor)) {
      throw new AppError('Match unavailable')
    }
    const expectedRevision = typeof args.revision === 'number' ? args.revision : 1
    if (current.revision !== expectedRevision) {
      throw new AppError('The offer changed. Reopen it to review the updated items.', 'GL409')
    }
    const replacementId = typeof args.offerId === 'string' ? args.offerId : ''
    const actorIdx = current.userIds.indexOf(actor)
    const targetId = current.itemIds[1 - actorIdx]
    const replacement = replacementId ? await tx.getItem(replacementId) : null
    if (
      !replacement ||
      replacement.ownerId !== actor ||
      replacement.status !== 'active' ||
      current.itemIds.includes(replacementId)
    ) {
      throw new AppError('Choose a different active item you own')
    }
    const expectedOfferRevision = typeof args.offerRevision === 'number' ? args.offerRevision : 1
    if (replacement.revision !== expectedOfferRevision) {
      throw new AppError('The replacement item changed. Choose it again.', 'GL409')
    }
    const target = await tx.getItem(targetId)
    if (!target || target.status !== 'active') {
      throw new AppError('Choose a different active item you own')
    }
    const canonical = canonicalTwo(replacement, target)
    const conflict = await tx.findPairByItemKey(canonical.key)
    if (conflict && (conflict.status === 'pending' || conflict.status === 'confirmed')) {
      throw new AppError('Those items already have a match')
    }
    await actInTx(tx, actor, 'decline', { id: current.id })
    return actInTx(tx, actor, 'request', { id: replacementId, targetId })
  }

  // ── Bundle ──────────────────────────────────────────────────────────────
  if (op === 'bundle') {
    const rawIds = Array.isArray(args.itemIds) ? args.itemIds.map(String) : []
    const total = rawIds.length
    if (total < 2 || total > 8) throw new AppError('Choose 2 to 8 items')

    const seen = new Set<string>()
    const resolved: ItemDoc[] = []
    for (const id of rawIds) {
      if (seen.has(id)) throw new AppError('Choose 1 to 4 active items each from two people')
      seen.add(id)
      const item = await tx.getItem(id)
      if (!item || item.status !== 'active' || item.mystery !== null) {
        throw new AppError('Choose 1 to 4 active items each from two people')
      }
      resolved.push(item)
    }
    const owners = [...new Set(resolved.map((i) => i.ownerId))].sort()
    const nGiven = resolved.filter((i) => i.ownerId === actor).length
    if (owners.length !== 2 || nGiven < 1 || nGiven > 4 || total - nGiven < 1 || total - nGiven > 4) {
      throw new AppError('Choose 1 to 4 active items each from two people')
    }
    const versions = resolved.map((i) => i.revision)
    const expectedVersions = Array.isArray(args.itemRevisions) ? args.itemRevisions : null
    if (!expectedVersions || JSON.stringify(versions) !== JSON.stringify(expectedVersions)) {
      throw new AppError('A listing changed. Review the bundle again.', 'GL409')
    }
    const partner = owners.find((o) => o !== actor)!
    if (hiddenIds.has(partner)) throw new AppError('This exchange is unavailable')
    if (!pairFitsTerms(resolved, owners, now)) {
      throw new AppError('These offers do not meet the exchange limits')
    }

    const sortedIds = [...rawIds].sort()
    const key = itemKey(sortedIds)
    const existing = await tx.findPairByItemKey(key)
    if (existing && (existing.status === 'pending' || existing.status === 'confirmed' || existing.status === 'completed')) {
      throw new AppError('These items already have a trade together')
    }

    if (k) {
      const prev = await tx.getPair(k)
      const expectedRev = typeof args.revision === 'number' ? args.revision : undefined
      if (
        !prev ||
        prev.status !== 'pending' ||
        prev.userIds.length !== 2 ||
        !owners.every((o) => prev.userIds.includes(o)) ||
        prev.revision !== expectedRev
      ) {
        throw new AppError('The offer changed. Review it again.', 'GL409')
      }
      await actInTx(tx, actor, 'decline', { id: prev.id })
    }

    if (total === 2) {
      const mine = resolved.find((i) => i.ownerId === actor)!
      const theirs = resolved.find((i) => i.ownerId !== actor)!
      return actInTx(tx, actor, 'request', { id: mine.id, targetId: theirs.id })
    }

    const resultId = pairDocId(sortedIds)
    if (existing) {
      existing.status = 'pending'
      existing.accepted = []
      existing.requestedBy = actor
      existing.userIds = owners
      existing.createdAt = now
      existing.updatedAt = now
      resetPairForPending(existing)
      await tx.deleteExchangeCodesByTrade(existing.id, actor)
      await tx.setPair(existing)
    } else {
      await tx.setPair({
        id: resultId,
        itemIds: sortedIds,
        itemKey: key,
        userIds: owners,
        status: 'pending',
        accepted: [],
        requestedBy: actor,
        revision: 1,
        receipts: [],
        arrived: [],
        verified: [],
        disputed: false,
        meeting: null,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      })
    }
    await signalGroup(tx, owners, false)
    return resultId
  }

  // ── Loop (3–8 person rings) ─────────────────────────────────────────────
  if (op === 'loop') {
    const rawIds = Array.isArray(args.itemIds) ? args.itemIds.map(String) : []
    const n = rawIds.length
    if (n < 3 || n > 8) throw new AppError('Choose 3 to 8 listings')
    const items: ItemDoc[] = []
    for (const id of rawIds) {
      const item = await tx.getItem(id)
      if (!item || item.status !== 'active' || item.mystery !== null) {
        throw new AppError('Loop unavailable')
      }
      items.push(item)
    }
    const members = items.map((i) => i.ownerId)
    if (new Set(members).size !== n || members[0] !== actor) {
      throw new AppError('Loop unavailable')
    }
    for (let i = 0; i < n; i++) {
      if (!items[i].wants.includes(items[(i + 1) % n].category)) {
        throw new AppError('Loop unavailable')
      }
    }
    const versions = items.map((i) => i.revision)
    const expected = Array.isArray(args.itemRevisions) ? args.itemRevisions : Array(n).fill(1)
    if (JSON.stringify(versions) !== JSON.stringify(expected)) {
      throw new AppError('A listing changed. Review the loop again.', 'GL409')
    }
    if (members.some((m) => hiddenIds.has(m))) throw new AppError('This exchange is unavailable')
    if (!pairFitsTerms(items, members, now)) {
      throw new AppError('These offers do not meet the exchange limits')
    }

    let pivot = 0
    for (let i = 1; i < n; i++) {
      if (rawIds[i] < rawIds[pivot]) pivot = i
    }
    const rotatedIds = [...rawIds.slice(pivot), ...rawIds.slice(0, pivot)]
    const rotatedMembers = [...members.slice(pivot), ...members.slice(0, pivot)]
    const key = itemKey(rotatedIds)
    const tradeId = pairDocId(rotatedIds)
    const existing = await tx.findPairByItemKey(key)

    if (existing) {
      if (
        JSON.stringify(existing.userIds) !== JSON.stringify(rotatedMembers) ||
        (existing.status !== 'pending' && existing.status !== 'cancelled')
      ) {
        throw new AppError('Loop unavailable')
      }
      if (existing.status === 'pending') return existing.id
      existing.status = 'pending'
      existing.accepted = [actor]
      existing.requestedBy = actor
      existing.createdAt = now
      existing.updatedAt = now
      resetPairForPending(existing)
      await tx.deleteExchangeCodesByTrade(existing.id, actor)
      await tx.setPair(existing)
    } else {
      await tx.setPair({
        id: tradeId,
        itemIds: rotatedIds,
        itemKey: key,
        userIds: rotatedMembers,
        status: 'pending',
        accepted: [actor],
        requestedBy: actor,
        revision: 1,
        receipts: [],
        arrived: [],
        verified: [],
        disputed: false,
        meeting: null,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      })
    }
    await signalGroup(tx, rotatedMembers, false)
    return tradeId
  }

  // ── Pair-targeted operations ────────────────────────────────────────────
  if (!k) throw new AppError('Match unavailable')
  const pair = await tx.getPair(k)
  if (!pair || !pair.userIds.includes(actor)) {
    throw new AppError('Match unavailable')
  }
  const members = pair.userIds
  const actorIdx = members.indexOf(actor)
  const targetUser = members[(actorIdx + 1) % members.length]
  let broadcast = false

  if (op === 'message') {
    if (pair.status !== 'pending' && pair.status !== 'confirmed') {
      throw new AppError('Action unavailable')
    }
    if (members.some((m) => hiddenIds.has(m))) throw new AppError('Chat unavailable')
    const text = typeof args.text === 'string' ? args.text.trim() : ''
    if (!photo && !text) throw new AppError('Empty message')
    if (text.length > 4000) throw new AppError('Messages can be up to 4,000 characters.')
    if (photo && !isMediaRef(photo)) {
      const parts = photo.split('/')
      if (!isValidPhotoForUser(actor, photo) || parts[1] !== 'chats' || parts[2] !== k) {
        throw new AppError('Invalid chat photo')
      }
    }
    await tx.setMessage({
      id: tx.randomId(),
      matchId: k,
      senderId: actor,
      participants: [...members],
      text,
      photo,
      createdAt: now,
    })
  } else if (op === 'rate') {
    if (pair.status !== 'completed') throw new AppError('Action unavailable')
    const stars = Number(args.stars)
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      throw new AppError('Choose a rating from 1 to 5 stars.')
    }
    const existing = await tx.getRating(k, actor)
    if (existing) throw new AppError('You already rated this swap.')
    await tx.setRating({
      id: `${k}_${actor}`,
      matchId: k,
      fromId: actor,
      toId: targetUser,
      stars,
    })
    broadcast = true
  } else if (op === 'complete') {
    if (pair.status !== 'confirmed') throw new AppError('Action unavailable')
    if (pair.disputed || !pair.userIds.every((u) => pair.receipts.includes(u))) {
      throw new AppError('Missing handovers')
    }
    const reserved = await tx.listItemsBySwap(k)
    for (const item of reserved) {
      if (item.status === 'reserved') {
        await tx.setItemStatus(item.id, 'swapped', k, item.revision, now)
      }
    }
    pair.status = 'completed'
    pair.updatedAt = now
    await tx.setPair(pair)
    await tx.deleteExchangeCodesByTrade(k, actor)
    broadcast = true
  } else if (op === 'decline') {
    if (pair.status !== 'pending') throw new AppError('Action unavailable')
    pair.status = 'declined'
    pair.updatedAt = now
    await tx.setPair(pair)
  } else if (op === 'accept') {
    if (pair.status !== 'pending') throw new AppError('Action unavailable')
    const expectedRev = typeof args.revision === 'number' ? args.revision : 1
    if (pair.revision !== expectedRev) {
      throw new AppError('The offer changed. Reopen it to review the updated items.', 'GL409')
    }
    if (pair.accepted.includes(actor)) return pair.id
    if (members.some((m) => hiddenIds.has(m))) throw new AppError('This exchange is unavailable')

    const pairItems: ItemDoc[] = []
    for (const itemId of pair.itemIds) {
      const item = await tx.getItem(itemId)
      if (!item || item.status !== 'active') throw new AppError('Items no longer available')
      pairItems.push(item)
    }

    pair.accepted = [...pair.accepted, actor]
    if (members.every((u) => pair.accepted.includes(u))) {
      if (!pairFitsTerms(pairItems, members, now)) {
        throw new AppError('These offers do not meet the exchange limits')
      }
      for (const item of pairItems) {
        await tx.setItemStatus(item.id, 'reserved', pair.id, item.revision, now)
      }
      // Cancel caller's competing pending offers sharing any item
      const myPairs = await tx.listUserPairs(actor)
      const reservedSet = new Set(pair.itemIds)
      for (const other of myPairs) {
        if (other.id !== pair.id && other.status === 'pending' && other.itemIds.some((id) => reservedSet.has(id))) {
          other.status = 'cancelled'
          other.accepted = []
          other.updatedAt = now
          await tx.setPair(other)
        }
      }
      pair.status = 'confirmed'
      broadcast = true
    }
    pair.updatedAt = now
    await tx.setPair(pair)
  } else {
    throw new AppError('Action unavailable')
  }

  await signalGroup(tx, members, broadcast)
  return pair.id
}

export async function act(
  store: Store,
  actor: string,
  op: string,
  args: Record<string, unknown> = {},
): Promise<string> {
  return store.runTransaction((tx) => actInTx(tx, actor, op, args))
}

export async function publish(
  store: Store,
  actor: string,
  args: Record<string, unknown>,
): Promise<string> {
  if (!actor) throw new AppError('Sign in first', 'UNAUTHENTICATED')
  return store.runTransaction(async (tx) => {
    await requirePerson(tx, actor)
    const now = tx.now()

    const angles = Array.isArray(args.angles) ? args.angles.map(String) : []
    if (angles.length > 11 || angles.some((p) => !isValidItemPhoto(actor, p))) {
      throw new AppError('Invalid item photos')
    }

    const k = typeof args.id === 'string' && args.id ? args.id : null
    if (k && args.revision !== undefined) {
      const existing = await tx.getItem(k)
      if (!existing || existing.ownerId !== actor || existing.revision !== args.revision) {
        throw new AppError('The listing changed. Open it again.', 'GL409')
      }
    }

    const band = typeof args.mystery === 'string' && args.mystery ? args.mystery : null
    const rawWants = Array.isArray(args.wants) ? args.wants.map(String) : []
    const rawExact = Array.isArray(args.wantedItemIds) ? args.wantedItemIds.map(String) : []

    if (!k && !band) {
      const distinctCount = new Set(rawWants).size + new Set(rawExact).size
      if (distinctCount < 3) throw new AppError('Choose at least three different wants')
    }

    const terms = args.terms !== undefined ? validateTerms(args.terms, now) : undefined

    if (!band) {
      const resultId = await actInTx(tx, actor, 'save', {
        ...args,
        _terms: terms,
      })
      const saved = await tx.getItem(resultId)
      if (saved && saved.ownerId === actor) {
        saved.angles = angles
        await tx.setItem(saved)
      }
      return resultId
    }

    // Mystery box path: keep real content and photo strictly inside box_contents/{boxId}.
    if (!VALUE_BAND_SET.has(band)) {
      throw new AppError('Choose categories and one private photo for your mystery box')
    }
    let photo = typeof args.photo === 'string' ? args.photo : ''
    const cat = typeof args.category === 'string' ? args.category : ''
    const condition = typeof args.condition === 'string' ? args.condition : ''
    const name = typeof args.name === 'string' ? args.name.trim() : ''
    const description = typeof args.description === 'string' ? args.description : ''
    const wanted = [...new Set(rawWants)]

    if (
      !photo ||
      !isValidMysteryPhoto(actor, photo) ||
      angles.length > 0 ||
      rawExact.length > 0 ||
      !name ||
      name.length > 100 ||
      description.length > 3000 ||
      !VALID_ITEM_CONDITIONS.has(condition) ||
      !CATEGORY_SET.has(cat) ||
      wanted.length === 0 ||
      wanted.some((w) => !CATEGORY_SET.has(w))
    ) {
      throw new AppError('Choose categories and one private photo for your mystery box')
    }

    // Copy media:<id> JPEG data URL into box_contents.photo so recipient sees it on unwrap.
    if (isMediaRef(photo)) {
      const media = await tx.getMedia(mediaIdFromRef(photo))
      if (media?.dataUrl) photo = media.dataUrl
    }

    let boxId = k
    let existingItem: ItemDoc | null = null
    if (boxId) {
      existingItem = await tx.getItem(boxId)
      if (!existingItem || existingItem.ownerId !== actor || !existingItem.mystery || existingItem.status !== 'active') {
        throw new AppError('Box unavailable')
      }
      await cancelPendingForItem(tx, actor, boxId, now)
    } else {
      boxId = tx.randomId()
    }

    const boxItem: ItemDoc = {
      id: boxId,
      ownerId: actor,
      name: `Mystery box · ${cat}`,
      description: '',
      condition,
      category: cat,
      wants: wanted,
      wantedItemIds: [],
      photo: '',
      angles: [],
      mystery: band,
      terms: {},
      status: 'active',
      swapId: null,
      revision: existingItem ? existingItem.revision + 1 : 1,
      isDemo: false,
      createdAt: existingItem ? existingItem.createdAt : now,
      updatedAt: now,
    }
    await tx.setItem(boxItem)

    const existingBox = await tx.getBox(boxId)
    await tx.setBox({
      listing: boxId,
      ownerId: actor,
      name,
      description,
      photo,
      openedBy: existingBox?.openedBy ?? null,
    })

    const catalogItems = await tx.listItems()
    const blockEdges = await tx.listBlockedWith(actor)
    const hiddenIds = buildBlockedSet(blockEdges, actor)
    for (const other of catalogItems) {
      if (
        other.status !== 'active' ||
        other.ownerId === actor ||
        other.mystery !== band ||
        !wanted.includes(other.category) ||
        !other.wants.includes(cat)
      ) {
        continue
      }
      if (hiddenIds.has(other.ownerId)) continue
      const canonical = canonicalTwo(boxItem, other)
      const existingPair = await tx.findPairByItemKey(canonical.key)
      if (existingPair) {
        if (existingPair.status !== 'pending') resetPairForPending(existingPair)
        existingPair.status = 'pending'
        existingPair.accepted = []
        existingPair.userIds = canonical.userIds
        existingPair.createdAt = now
        existingPair.updatedAt = now
        await tx.deleteExchangeCodesByTrade(existingPair.id, actor)
        await tx.setPair(existingPair)
      } else {
        await tx.setPair({
          id: canonical.id,
          itemIds: canonical.itemIds,
          itemKey: canonical.key,
          userIds: canonical.userIds,
          status: 'pending',
          accepted: [],
          requestedBy: null,
          revision: 1,
          receipts: [],
          arrived: [],
          verified: [],
          disputed: false,
          meeting: null,
          isDemo: false,
          createdAt: now,
          updatedAt: now,
        })
      }
    }

    await signalGroup(tx, [actor], true)
    return boxId
  })
}

export async function wishlist(
  store: Store,
  actor: string,
  itemId: string,
  saving: boolean,
): Promise<void> {
  if (!actor || !itemId || typeof saving !== 'boolean') {
    throw new AppError('Invalid request')
  }
  await store.runTransaction(async (tx) => {
    const me = await requirePerson(tx, actor)
    if (saving) {
      const item = await tx.getItem(itemId)
      if (!item || item.status !== 'active' || item.ownerId === actor) {
        throw new AppError('This listing is unavailable')
      }
      me.saved = [itemId, ...me.saved.filter((id) => id !== itemId)]
    } else {
      me.saved = me.saved.filter((id) => id !== itemId)
    }
    await tx.setPerson(me)
    await tx.signalUsers([actor])
  })
}

export async function availability(
  store: Store,
  actor: string,
  listingId: string,
  paused: boolean,
): Promise<void> {
  if (!actor) throw new AppError('Sign in first', 'UNAUTHENTICATED')
  await store.runTransaction(async (tx) => {
    await requirePerson(tx, actor)
    const now = tx.now()
    const item = await tx.getItem(listingId)
    const expectedStatus = paused ? 'active' : 'paused'
    if (!item || item.ownerId !== actor || item.mystery !== null || item.status !== expectedStatus) {
      throw new AppError('Listing unavailable')
    }
    if (paused) {
      await cancelPendingForItem(tx, actor, listingId, now)
      item.status = 'paused'
      item.revision += 1
      item.updatedAt = now
      await tx.setItem(item)
    } else {
      item.status = 'active'
      if (item.terms.expires !== undefined && item.terms.expires <= now) {
        const nextTerms = { ...item.terms }
        delete nextTerms.expires
        item.terms = nextTerms
      }
      item.updatedAt = now
      await tx.setItem(item)
      await actInTx(tx, actor, 'save', {
        id: item.id,
        name: item.name,
        description: item.description,
        condition: item.condition,
        category: item.category,
        wants: item.wants,
        photo: item.photo,
      })
    }
    await signalGroup(tx, [actor], true)
  })
}

export async function unwrap(store: Store, actor: string, matchId: string): Promise<void> {
  if (!actor) throw new AppError('Sign in first', 'UNAUTHENTICATED')
  await store.runTransaction(async (tx) => {
    await requirePerson(tx, actor)
    const pair = await tx.getPair(matchId)
    if (!pair || pair.status !== 'completed' || !pair.userIds.includes(actor)) {
      throw new AppError('Complete a mystery swap before opening your gift')
    }
    let updated = false
    for (const itemId of pair.itemIds) {
      const item = await tx.getItem(itemId)
      if (!item || item.swapId !== matchId || item.status !== 'swapped' || item.ownerId === actor || !item.mystery) {
        continue
      }
      await tx.unwrapBox(item.id, actor)
      updated = true
    }
    if (!updated) throw new AppError('Complete a mystery swap before opening your gift')
    await tx.signalUsers([actor])
  })
}

export async function meet(
  store: Store,
  actor: string,
  op: string,
  args: Record<string, unknown>,
): Promise<string> {
  if (!actor) throw new AppError('Sign in first', 'UNAUTHENTICATED')
  return store.runTransaction(async (tx) => {
    await requirePerson(tx, actor)
    const now = tx.now()
    const matchId = typeof args.id === 'string' ? args.id : ''
    const pair = matchId ? await tx.getPair(matchId) : null
    const expectedRev = typeof args.revision === 'number' ? args.revision : 1

    if (
      !pair ||
      !pair.userIds.includes(actor) ||
      pair.status !== 'confirmed' ||
      pair.disputed ||
      pair.revision !== expectedRev
    ) {
      throw new AppError('Exchange unavailable or changed')
    }

    const n = pair.userIds.length
    const idx = pair.userIds.indexOf(actor)
    const supplier = pair.userIds[(idx + 1) % n]
    const recipient = pair.userIds[(idx - 1 + n) % n]
    let changed = false

    if (op === 'schedule' && pair.receipts.length === 0 && pair.arrived.length === 0) {
      const place = typeof args.place === 'string' ? args.place.trim() : ''
      const time = Number(args.time)
      if (place.length < 2 || place.length > 120 || !Number.isFinite(time) || time <= now) {
        throw new AppError('Choose a public place and a future time')
      }
      pair.meeting = { place, time }
      pair.updatedAt = now
      await tx.setPair(pair)
    } else if (op === 'arrive') {
      pair.arrived = [...pair.arrived.filter((u) => u !== actor), actor]
      pair.updatedAt = now
      await tx.setPair(pair)
    } else if (op === 'code') {
      const codeValue = tx.randomId().replace(/-/g, '').slice(0, 12).toLowerCase()
      await tx.setExchangeCode({
        id: `${matchId}_${actor}`,
        trade: matchId,
        issuer: actor,
        recipient,
        code: codeValue,
        expiresAt: now + 5 * 60_000,
      })
      return codeValue
    } else if (op === 'verify') {
      const submitted = typeof args.code === 'string' ? args.code.trim().toLowerCase() : ''
      const stored = await tx.getExchangeCode(matchId, supplier)
      if (!stored || stored.expiresAt <= now || stored.code !== submitted) {
        throw new AppError('Incorrect or expired exchange code')
      }
      await tx.deleteExchangeCode(matchId, supplier)
      pair.verified = [...pair.verified.filter((u) => u !== actor), actor]
      pair.updatedAt = now
      await tx.setPair(pair)
    } else if (op === 'cancel' && pair.receipts.length === 0) {
      pair.status = 'cancelled'
      pair.accepted = []
      pair.updatedAt = now
      await tx.setPair(pair)
      const reserved = await tx.listItemsBySwap(matchId)
      for (const item of reserved) {
        if (item.status === 'reserved') {
          await tx.setItemStatus(item.id, 'active', null, item.revision + 1, now)
        }
      }
      changed = true
    } else if (op === 'dispute') {
      const reason = typeof args.reason === 'string' ? args.reason.trim() : ''
      if (reason.length < 3 || reason.length > 500) {
        throw new AppError('Describe the problem')
      }
      pair.disputed = true
      pair.updatedAt = now
      await tx.setPair(pair)
      await tx.setReport({
        id: tx.randomId(),
        actor,
        subject: supplier,
        messageId: null,
        reason,
        filed: now,
      })
    } else if (op === 'receipt') {
      const list = Array.isArray(args.items) ? args.items.map(String) : []
      if (JSON.stringify(list) !== JSON.stringify(pair.itemIds)) {
        throw new AppError('Check every item before confirming')
      }
      pair.receipts = [...pair.receipts.filter((u) => u !== actor), actor]
      pair.updatedAt = now
      await tx.setPair(pair)
      if (pair.userIds.every((u) => pair.receipts.includes(u))) {
        await actInTx(tx, actor, 'complete', { id: matchId })
        changed = true
      }
    } else {
      throw new AppError('Action unavailable')
    }

    if (changed || op === 'dispute') {
      await tx.deleteExchangeCodesByTrade(matchId, actor)
    }
    await signalGroup(tx, pair.userIds, changed)
    return op === 'receipt' && changed ? 'completed' : 'recorded'
  })
}

export async function personal(
  store: Store,
  actor: string,
  op: string,
  args: Record<string, unknown>,
): Promise<void> {
  if (!actor) throw new AppError('Personal account required', 'PERMISSION_DENIED')
  await store.runTransaction(async (tx) => {
    const me = await tx.getPerson(actor)
    if (!me) throw new AppError('Personal account required', 'PERMISSION_DENIED')
    const now = tx.now()

    if (op === 'preferences') {
      const interests = typeof args.interests === 'string' ? args.interests.trim() : ''
      const meetup = typeof args.meetup === 'string' ? args.meetup.trim() : ''
      const availabilityText = typeof args.availability === 'string' ? args.availability.trim() : ''
      if (interests.length > 200 || meetup.length > 120 || availabilityText.length > 100) {
        throw new AppError('Preferences are too long')
      }
      me.interests = interests
      me.meetup = meetup
      me.availability = availabilityText
      await tx.setPerson(me)
      await tx.signalUsers([actor])
      return
    }

    const target = typeof args.target === 'string' ? args.target : ''
    if (!target || target === actor) throw new AppError('Member unavailable')
    const targetPerson = await tx.getPerson(target)
    if (!targetPerson) throw new AppError('Member unavailable')

    if (op === 'report') {
      const messageId = typeof args.message === 'string' && args.message ? args.message : null
      if (messageId) {
        const myPairs = await tx.listUserPairs(actor)
        const msgs = await tx.listMessagesByMatches(
          myPairs.map((p) => p.id),
          actor,
        )
        const found = msgs.find((m) => m.id === messageId && m.senderId === target)
        if (!found) throw new AppError('Message unavailable')
      }
      const reason = typeof args.reason === 'string' ? args.reason.trim() : ''
      if (reason.length < 3 || reason.length > 500) throw new AppError('Describe the problem')
      await tx.setReport({
        id: tx.randomId(),
        actor,
        subject: target,
        messageId,
        reason,
        filed: now,
      })
      return
    }

    if (op === 'block') {
      const pairs = await tx.listUserPairs(actor)
      for (const pair of pairs) {
        if (pair.status === 'pending' && pair.userIds.includes(target)) {
          pair.status = 'cancelled'
          pair.accepted = []
          pair.updatedAt = now
          await tx.setPair(pair)
        }
      }
      me.blocked = [...me.blocked.filter((id) => id !== target), target]
      await tx.setPerson(me)
      await tx.setBlock(actor, target)
      await tx.signalCatalog()
      await tx.signalUsers([actor])
      return
    }

    if (op === 'unblock') {
      me.blocked = me.blocked.filter((id) => id !== target)
      await tx.setPerson(me)
      await tx.deleteBlock(actor, target)
      await tx.signalCatalog()
      await tx.signalUsers([actor])
      return
    }

    throw new AppError('Invalid action')
  })
}

export { GENERAL_PHOTO_RE }
