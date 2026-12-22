import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { createDemo } from '../src/data/demo'
import { findLoops, loopIds } from '../src/data/loops'
import type { Listing, Repository, Snapshot } from '../src/data/types'

function item(id: string, ownerId: string, category: string, ...wants: string[]): Listing {
  return {
    id,
    ownerId,
    category,
    wants,
    name: category,
    description: '',
    condition: 'Good',
    photo: 'sample.jpg',
    status: 'active',
    createdAt: 1,
    updatedAt: 1,
  }
}

function seed(): Snapshot {
  return {
    uid: 'amy',
    profiles: ['amy', 'ben', 'chen', 'dev'].map((id) => ({
      id,
      name: id,
      location: '',
      photo: '',
      notifyMatches: true,
      notifyMessages: true,
    })),
    listings: [
      item('z', 'amy', 'Water bottle', 'Headphones'),
      item('a', 'ben', 'Headphones', 'Book'),
      item('m', 'chen', 'Book', 'Water bottle'),
      item('s', 'amy', 'Backpack', 'Headphones'),
      item('d', 'dev', 'Charger', 'Notebook'),
    ],
    matches: [],
    messages: [],
  }
}

function view(repo: Repository) {
  return new Promise<Snapshot>((resolve, reject) => {
    const stop = repo.subscribe((state) => {
      stop()
      resolve(state)
    }, reject)
  })
}

test('Loop Finder follows categories in order and hides proposals until cancellation', async () => {
  const repo = createDemo(seed)
  const discover = async () => findLoops(await view(repo), false).map(loopIds)
  assert.deepEqual(await discover(), [['z', 'a', 'm']])
  await repo.switchUser!('ben')
  assert.deepEqual(await discover(), [['a', 'm', 'z']])
  await repo.proposeLoop(['a', 'm', 'z'])
  await repo.switchUser!('amy')
  assert.deepEqual(await discover(), [])
  await repo.saveListing(item('z', 'amy', 'Water bottle', 'Headphones'), 'z')
  assert.deepEqual(await discover(), [['z', 'a', 'm']])
  await assert.rejects(repo.proposeLoop(['z', 'a', 'm']), /listing changed/)
  const again = await repo.proposeLoop(['z', 'a', 'm'], [2, 1, 1])
  await repo.switchUser!('chen')
  await repo.decline(again)
  assert.deepEqual(await discover(), [])
})

test('Loop Finder requires three available owners and checks every city when filtering', () => {
  const data = seed()
  const [amy, ben, chen] = data.profiles
  const candidates = () => findLoops(data, true).map(loopIds)
  assert.deepEqual(candidates(), [])
  amy.location = 'Singapore'
  ben.location = 'Queenstown, Singapore'
  chen.location = 'Bangkok'
  assert.deepEqual(candidates(), [])
  chen.location = 'Tampines, singapore'
  assert.deepEqual(candidates(), [['z', 'a', 'm']])
  const book = data.listings[2]
  book.status = 'reserved'
  assert.deepEqual(candidates(), [])
  book.status = 'active'
  book.ownerId = ben.id
  assert.deepEqual(candidates(), [])
  book.ownerId = chen.id
  book.wants = []
  book.wantedItemIds = ['z']
  assert.deepEqual(candidates(), [])
})

test('reversing a loop is a different trade, not a duplicate proposal', async () => {
  const repo = createDemo(() => {
    const data = seed()
    data.listings[0].wants.push('Book', 'Headphones')
    data.listings[1].wants.push('Water bottle')
    data.listings[2].wants.push('Headphones')
    return data
  })
  const forward = await repo.proposeLoop(['z', 'a', 'm'])
  assert.deepEqual(findLoops(await view(repo), false).map(loopIds), [['z', 'm', 'a']])
  const reverse = await repo.proposeLoop(['z', 'm', 'a'])
  assert.notEqual(forward, reverse)
  assert.equal((await view(repo)).matches.length, 2)
  assert.deepEqual(findLoops(await view(repo), false), [])
})

test('one directed loop has three private participants and reserves only on the third approval', async () => {
  const repo = createDemo(seed)
  const id = await repo.proposeLoop(['z', 'a', 'm'])
  await repo.sendMessage(id, 'Meet at the library?')
  await repo.switchUser!('ben')
  assert.equal(await repo.proposeLoop(['a', 'm', 'z']), id)
  const state = await view(repo)
  assert.equal(state.matches.length, 1)
  const [match] = state.matches
  assert.deepEqual(match.itemIds, ['a', 'm', 'z'])
  assert.deepEqual(match.userIds, ['ben', 'chen', 'amy'])
  assert.equal(match.requestedBy, 'amy')
  assert.deepEqual(match.accepted, ['amy'])
  assert.equal(state.messages[0].senderId, 'amy')
  await repo.accept(id)
  await repo.accept(id)
  await assert.rejects(repo.complete(id))
  const pending = await view(repo)
  assert.deepEqual(pending.matches[0].accepted, ['amy', 'ben'])
  assert.ok(pending.listings.every((listing) => listing.status === 'active'))

  await repo.switchUser!('dev')
  const outsider = await view(repo)
  assert.deepEqual(outsider.matches, [])
  assert.deepEqual(outsider.messages, [])
  await assert.rejects(repo.accept(id))
  await assert.rejects(repo.sendMessage(id, 'Unknown'))
  await assert.rejects(repo.decline(id))
  await repo.switchUser!('chen')
  assert.equal(await repo.proposeLoop(['m', 'z', 'a']), id)
  assert.deepEqual((await view(repo)).matches[0].accepted, ['amy', 'ben'])
  await repo.accept(id)
  const reserved = await view(repo)
  assert.equal(reserved.matches[0].status, 'confirmed')
  assert.deepEqual(
    reserved.listings.filter((l) => l.status === 'reserved' && l.swapId === id).map((l) => l.id),
    ['z', 'a', 'm'],
  )
  await assert.rejects(repo.deleteListing('m'))
  assert.equal(await repo.complete(id), false)
  await repo.switchUser!('amy')
  assert.equal(await repo.complete(id), false)
  await repo.switchUser!('ben')
  assert.equal(await repo.complete(id), true)
  await assert.rejects(repo.sendMessage(id, 'Too late'))
  for (const uid of ['amy', 'ben', 'chen']) {
    await repo.switchUser!(uid)
    await repo.rate(id, 5)
    await assert.rejects(repo.rate(id, 4))
  }
  const completed = await view(repo)
  assert.equal(completed.listings.filter((l) => l.status === 'swapped').length, 3)
  assert.deepEqual(
    completed.ratings?.map((r) => r.toId),
    ['ben', 'chen', 'amy'],
  )
})

test('loops require three active owners with a directed category match, starting with the caller', async () => {
  const repo = createDemo(seed)
  await assert.rejects(repo.proposeLoop(['a', 'm', 'z']))
  await assert.rejects(repo.proposeLoop(['z', 'm', 'a']))
  await assert.rejects(repo.proposeLoop(['z', 'a', 'z']))
  await assert.rejects(repo.proposeLoop(['z', 'a', 'missing']))
  await repo.saveListing(item('s', 'amy', 'Book', 'Water bottle'), 's')
  await assert.rejects(repo.proposeLoop(['z', 'a', 's']))
  await repo.saveListing({ ...item('z', 'amy', 'Water bottle'), wantedItemIds: ['a'] }, 'z')
  await assert.rejects(repo.proposeLoop(['z', 'a', 'm']))
  assert.ok((await view(repo)).matches.every((m) => m.itemIds.length === 2))
})

test('an edit cancels a proposed loop, a deliberate retry clears approvals and a decline closes it', async () => {
  const repo = createDemo(seed)
  const id = await repo.proposeLoop(['z', 'a', 'm'])
  await repo.switchUser!('ben')
  await repo.accept(id)
  await repo.saveListing({ ...item('a', 'ben', 'Headphones', 'Book'), description: 'Updated' }, 'a')
  assert.equal((await view(repo)).matches[0].status, 'cancelled')
  await assert.rejects(repo.accept(id))
  await assert.rejects(repo.proposeLoop(['a', 'm', 'z'], [1, 1, 1]), /listing changed/)
  assert.equal(await repo.proposeLoop(['a', 'm', 'z'], [2, 1, 1]), id)
  assert.deepEqual((await view(repo)).matches[0].accepted, ['ben'])
  await repo.switchUser!('chen')
  await assert.rejects(repo.accept(id, 1), /offer changed/)
  await repo.accept(id, 2)
  await repo.decline(id)
  await assert.rejects(repo.proposeLoop(['m', 'z', 'a'], [1, 1, 2]), /loop is closed/)
  await assert.rejects(repo.sendMessage(id, 'No'))
  assert.ok((await view(repo)).listings.every((l) => l.status === 'active'))
})

test('deletion cancels a pending loop and prevents stale actions', async () => {
  const repo = createDemo(seed)
  const id = await repo.proposeLoop(['z', 'a', 'm'])
  await repo.switchUser!('chen')
  await repo.deleteListing('m')
  await repo.switchUser!('ben')
  assert.equal((await view(repo)).matches[0].status, 'cancelled')
  await assert.rejects(repo.accept(id))
  await assert.rejects(repo.proposeLoop(['a', 'm', 'z']))
})

for (const winner of ['pair', 'loop']) {
  test('an overlapping ' + winner + ' can reserve its items only once', async () => {
    const space = crypto.randomUUID()
    const amy = createDemo(seed, space)
    const chen = createDemo(seed, space)
    const dev = createDemo(seed, space)
    await chen.switchUser!('chen')
    await dev.switchUser!('dev')
    const loop = await amy.proposeLoop(['z', 'a', 'm'])
    const pair = await amy.request('z', 'd')
    await amy.accept(pair)
    await amy.switchUser!('ben')
    await amy.accept(loop)
    const acceptPair = () => dev.accept(pair)
    const acceptLoop = () => chen.accept(loop)
    const results = await Promise.allSettled(
      winner === 'pair' ? [acceptPair(), acceptLoop()] : [acceptLoop(), acceptPair()],
    )
    assert.deepEqual(
      results.map((r) => r.status),
      ['fulfilled', 'rejected'],
    )
    await amy.switchUser!('amy')
    const state = await view(amy)
    assert.equal(state.matches.filter((m) => m.status === 'cancelled').length, 1)
    const confirmed = state.matches.find((m) => m.status === 'confirmed')!
    assert.equal(confirmed.id, winner === 'pair' ? pair : loop)
    assert.equal(
      state.listings.filter((l) => l.status === 'reserved' && l.swapId === confirmed.id).length,
      winner === 'pair' ? 2 : 3,
    )
  })
}

test('a counteroffer replaces a pending pair and leaves the old conversation separate', async () => {
  const repo = createDemo(seed)
  const old = await repo.request('z', 'a')
  await repo.switchUser!('ben')
  await repo.sendMessage(old, 'Could you offer something else?')
  await repo.accept(old)
  await repo.switchUser!('amy')
  const next = await repo.counter(old, 's')
  assert.notEqual(next, old)
  await assert.rejects(repo.accept(old))
  await assert.rejects(repo.sendMessage(old, 'Old thread'))
  await repo.sendMessage(next, 'Would you like my backpack?')
  const state = await view(repo)
  assert.equal(state.matches.find((m) => m.id === old)?.status, 'declined')
  assert.deepEqual(state.listings.find((l) => l.id === 's')?.wantedItemIds, ['a'])
  assert.deepEqual(
    state.messages.map((m) => m.matchId),
    [old, next],
  )
  const pending = state.matches.find((m) => m.id === next)!
  assert.equal(pending.requestedBy, 'amy')
  assert.deepEqual(pending.accepted, [])
  assert.equal(pending.status, 'pending')
  await repo.accept(next)
  await assert.rejects(repo.complete(next))
  await repo.switchUser!('ben')
  await repo.accept(next)
  const confirmed = await view(repo)
  assert.equal(confirmed.listings.find((l) => l.id === 'z')?.status, 'active')
  assert.equal(confirmed.listings.find((l) => l.id === 'a')?.swapId, next)
  assert.equal(confirmed.listings.find((l) => l.id === 's')?.swapId, next)
  await assert.rejects(repo.counter(next, 'z'))
})

test('a declined alternative may be reused but a pending one cannot lose approvals', async () => {
  const repo = createDemo(seed)
  const old = await repo.request('z', 'a')
  const other = await repo.request('s', 'a')
  await repo.accept(old)
  await repo.accept(other)
  const before = await view(repo)
  for (const bad of ['s', 'z', 'a', 'd', 'missing']) await assert.rejects(repo.counter(old, bad))
  assert.deepEqual(await view(repo), before)
  await repo.switchUser!('dev')
  await assert.rejects(repo.counter(old, 'd'))
  await repo.switchUser!('ben')
  await repo.decline(other)
  await repo.switchUser!('amy')
  assert.equal(await repo.counter(old, 's'), other)
  const state = await view(repo)
  assert.equal(state.matches.length, 2)
  assert.equal(state.matches.find((m) => m.id === old)?.status, 'declined')
  assert.deepEqual(state.matches.find((m) => m.id === other)?.accepted, [])
})

test('a failed counter leaves a group invitation and an unrelated pair intact', async () => {
  const repo = createDemo(seed)
  const loop = await repo.proposeLoop(['z', 'a', 'm'])
  const pair = await repo.request('z', 'd')
  await repo.deleteListing('s')
  await assert.rejects(repo.counter(loop, 's'), /two-person/)
  await assert.rejects(repo.counter(pair, 's'))
  const viewAfter = await view(repo)
  assert.equal(viewAfter.matches.length, 2)
  assert.ok(viewAfter.matches.every((m) => m.status === 'pending'))
})

test('a stale counteroffer cannot close a changed exchange or substitute a changed item', async () => {
  const repo = createDemo(seed)
  const original = await repo.request('z', 'a')
  await repo.saveListing(item('z', 'amy', 'Water bottle', 'Headphones'), 'z')
  await repo.saveListing(item('s', 'amy', 'Backpack', 'Headphones'), 's')
  await assert.rejects(repo.counter(original, 's', 1, 2), /offer changed/)
  await assert.rejects(repo.counter(original, 's', 2, 1), /replacement item changed/)
  assert.equal((await view(repo)).matches[0].status, 'pending')
  await repo.counter(original, 's', 2, 2)
  assert.equal((await view(repo)).matches[0].status, 'declined')
})
