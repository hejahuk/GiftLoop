import test from 'node:test'
import assert from 'node:assert/strict'
import { allocate, discover, loopIds, ringKey, findLoops } from '../src/data/loops'
import { pairsFor } from '../src/state'
import type { Listing, Profile, Snapshot } from '../src/data/types'
import { swapDatabase } from './shared-db'

const cats = ['Book', 'Mouse', 'Laptop', 'Guitar', 'Phone', 'Camera', 'Bag', 'Mug']

function baseProfile(id: string, name: string): Profile {
  return {
    id,
    name,
    photo: '',
    location: 'Singapore',
    notifyMatches: true,
    notifyMessages: true,
  }
}

function baseListing(id: string, ownerId: string, category: string, wants: string[]): Listing {
  return {
    id,
    ownerId,
    name: category,
    photo: '/images/books.webp',
    category,
    condition: 'Good',
    description: '',
    wants,
    status: 'active',
    createdAt: 1,
    updatedAt: 1,
  }
}

function ring(n: number): Snapshot {
  return {
    uid: '0',
    profiles: cats.slice(0, n).map((name, i) => baseProfile(String(i), name)),
    listings: cats.slice(0, n).map((category, i) =>
      baseListing('i' + i, String(i), category, [cats[(i + 1) % n]]),
    ),
    matches: [],
    messages: [],
  }
}

for (const n of [2, 3, 4, 5, 6, 7, 8])
  test('unique directed exchange of size ' + n, async (t) => {
    const data = ring(n)
    assert.equal(discover(data, { max: n - 1 }).loops.length, 0)
    const { loops } = discover(data, { max: n })
    assert.equal(loops.length, 1)
    const ids = loopIds(loops[0])
    assert.equal(ringKey(ids), ringKey([...ids.slice(1), ids[0]]))
    if (n < 3) return
    assert.notEqual(ringKey(ids), ringKey([...ids].reverse()))

    const { person, save, act, view } = await swapDatabase(t)
    const users: string[] = []
    const itemIds: string[] = []
    for (let i = 0; i < n; i++) {
      users.push(await person('p' + i))
      itemIds.push(await save(users[i], cats[i], [cats[(i + 1) % n]]))
    }
    const id = await act(users[0], 'loop', { itemIds })
    for (let i = 1; i < n; i++) {
      await act(users[i], 'accept', { id })
      const snap = await view(users[i])
      const pair = pairsFor(snap)[0]
      assert.equal(pair.theirs.id, itemIds[(i + 1) % n])
      assert.equal(pair.loop?.at(-1)?.item.id, itemIds[(i + n - 1) % n])
      assert.equal(pair.match.status, i === n - 1 ? 'confirmed' : 'pending')
    }
  })

test('ranking, filters, declined route and disjoint allocation', () => {
  const s = ring(4)
  s.listings[0].wants.push('Laptop')
  assert.equal(findLoops(s, false)[0].length, 4)
  s.listings[0].terms = { minimum: 5 }
  assert.equal(findLoops(s, false).length, 0)
  s.listings[1].terms = { value: 7 }
  assert.equal(findLoops(s, false).length, 1)
  const [a, b, c, d] = findLoops(s, false)[0]
  assert.equal(
    allocate([
      [a, b, c],
      [a, b],
      [c, d],
    ]).flat().length,
    4,
  )
  s.matches = [
    {
      id: 'one',
      itemIds: [a, b, c, d].map((x) => x.item.id),
      userIds: ['0', '1', '2', '3'],
      status: 'declined',
      accepted: [],
      createdAt: 1,
      updatedAt: 2,
    },
  ]
  assert.equal(findLoops(s, false).length, 0)
  s.matches = []
  s.listings[0].terms = { quality: 'New' }
  assert.equal(findLoops(s, false).length, 0)
})

test('Firebase four-person ring validates ownership, revisions, conflict and final supplier', async (t) => {
  const { person, act, view, save, completeAll } = await swapDatabase(t)
  const users: string[] = [],
    ids: string[] = []
  for (let i = 0; i < 4; i++) {
    users.push(await person('p' + i))
    ids.push(await save(users[i], cats[i], [cats[(i + 1) % 4]]))
  }
  const [a, b, c, d] = users
  const outsider = await person('other')
  const alternative = await save(outsider, 'Guitar', ['Book'])
  await assert.rejects(act(outsider, 'loop', { itemIds: ids }))
  await assert.rejects(act(a, 'loop', { itemIds: ids, itemRevisions: [1, 1, 2, 1] }))
  const id = await act(a, 'loop', { itemIds: ids })
  const conflict = await act(a, 'loop', { itemIds: [...ids.slice(0, 3), alternative] })
  assert.equal(await act(b, 'loop', { itemIds: [...ids.slice(1), ids[0]] }), id)
  await act(b, 'accept', { id })
  await act(c, 'accept', { id })
  await assert.rejects(act(outsider, 'accept', { id }))
  await assert.rejects(act(a, 'complete', { id }))
  await act(d, 'accept', { id })
  await assert.rejects(act(outsider, 'accept', { id: conflict }))
  const snap = await view(a)
  assert.equal(snap.listings.filter((i) => i.status === 'reserved').length, 4)
  assert.equal(snap.matches.find((m) => m.id === conflict)?.status, 'cancelled')
  const match = snap.matches.find((m) => m.id === id)!
  assert.equal(await completeAll(id, users, match.itemIds, match.revision), 'completed')
  await act(d, 'rate', { id, stars: 5 })
  assert.equal((await view(d)).ratings?.[0].toId, a)
})

test('dense catalogs keep the closing edge reachable', () => {
  const base = ring(3)
  const listings = Array.from({ length: 10000 }, (_, i) => ({
    ...base.listings[0],
    id: String(i),
    ownerId: String(i),
    category: String(i % 64),
    wants: [String((i + 1) % 64), String((i + 2) % 64), String((i + 63) % 64)],
  }))
  const profiles = listings.map((i) => ({ ...base.profiles[0], id: i.id }))
  const result = discover({ profiles, listings, matches: [] }, { viewer: '0', min: 3 })
  assert.ok(result.truncated && result.visits <= 60000 && result.loops.length === 120)
})
