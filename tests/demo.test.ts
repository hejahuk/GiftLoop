import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { createDemo } from '../src/data/demo'
import { canMatch, matchId } from '../src/data/matching'
import { createSeed } from '../src/data/seed'
import type { ListingInput, Repository, Snapshot } from '../src/data/types'

function blank(): Snapshot {
  return {
    uid: 'min',
    profiles: ['min', 'alice', 'ben'].map((id) => ({
      id,
      name: id,
      photo: '',
      location: '',
      notifyMatches: true,
      notifyMessages: true,
    })),
    listings: [],
    matches: [],
    messages: [],
  }
}

const database = () => 'test-' + crypto.randomUUID()
const makeDemo = (name = database()) => createDemo(blank, name)
const offer = (category: string, ...wants: string[]): ListingInput => ({
  name: category,
  photo: 'sample.jpg',
  category,
  description: 'Barely used.',
  condition: 'Good',
  wants,
})
const bottle = offer('Water bottle', 'Backpack', 'Power bank', 'Headphones')
const headphones = offer('Headphones', 'Keyboard', 'Book', 'Water bottle')

function waitFor(repo: Repository, ready: (state: Snapshot) => boolean = () => true) {
  return new Promise<Snapshot>((resolve, reject) => {
    const stop = repo.subscribe((state) => {
      if (!ready(state)) return
      clearTimeout(timer)
      stop()
      resolve(state)
    }, reject)
    const timer = setTimeout(() => {
      stop()
      reject(new Error('Timed out waiting for the demo to update.'))
    }, 2000)
  })
}

async function createPair(repo: Repository) {
  const a = await repo.saveListing(bottle)
  await repo.switchUser!('alice')
  const b = await repo.saveListing(headphones)
  return { a, b, id: matchId(a, b) }
}

test('sample data covers all reciprocal pairs and supports a mutually confirmed demo swap', async () => {
  const repo = createDemo(createSeed, database())
  const { listings, matches, uid } = await waitFor(repo)
  const expected = listings
    .filter((a) => a.ownerId === uid)
    .flatMap((a) => listings.filter((b) => canMatch(a, b)).map((b) => matchId(a.id, b.id)))
  assert.deepEqual(
    matches
      .filter((m) => m.status === 'pending')
      .map((m) => m.id)
      .sort(),
    expected.sort(),
  )
  const id = matchId('bottle', 'sony')
  await repo.accept(id)
  await repo.complete(id)
  await repo.switchUser!('alice')
  await repo.complete(id)
  const alice = await waitFor(repo)
  assert.equal(alice.matches.find((m) => m.id === id)?.status, 'completed')
  assert.equal(alice.listings.find((l) => l.id === 'sony')?.status, 'swapped')
})

test('matches any reciprocal choice, never self-matches or matches a one-sided want', async () => {
  const repo = makeDemo()
  const id = await repo.saveListing(bottle)
  await repo.saveListing(headphones)
  assert.equal((await waitFor(repo)).matches.length, 0)
  await repo.switchUser!('alice')
  const otherId = await repo.saveListing(offer('Headphones', 'Keyboard'))
  assert.equal((await waitFor(repo)).matches.length, 0)
  await repo.saveListing(headphones, otherId)
  const [first] = (await waitFor(repo)).matches
  assert.equal(first.id, matchId(otherId, id))
  assert.equal(first.id, matchId(id, otherId))
  assert.equal(first.status, 'pending')
  await repo.accept(first.id)
  await repo.saveListing({ ...headphones, condition: 'Fair' }, otherId)
  const state = await waitFor(repo)
  assert.equal(state.matches.length, 1)
  assert.deepEqual(state.matches[0].accepted, [])
  await repo.saveListing(offer('Headphones', 'Keyboard'), otherId)
  assert.equal((await waitFor(repo)).matches[0].status, 'cancelled')
  await assert.rejects(repo.accept(first.id))
})

test('declining keeps both listings active, editing can rematch and deletion closes the pair', async () => {
  const repo = makeDemo()
  const { a, b, id } = await createPair(repo)
  await repo.decline(id)
  await assert.rejects(repo.sendMessage(id, 'Hello'))
  await repo.saveListing(offer('Book', 'Shoes'))
  const declined = await waitFor(repo)
  assert.equal(declined.matches[0].status, 'declined')
  assert.ok(declined.listings.every((item) => item.status === 'active'))
  await repo.saveListing({ ...headphones, description: 'New details.' }, b)
  const matched = await waitFor(repo)
  assert.equal(matched.matches.length, 1)
  assert.equal(matched.matches[0].status, 'pending')
  await assert.rejects(repo.deleteListing(a))
  await assert.rejects(repo.saveListing(headphones, a))
  await repo.deleteListing(b)
  const removed = await waitFor(repo)
  assert.equal(removed.matches[0].status, 'cancelled')
  assert.equal(removed.listings.find((item) => item.id === b)?.status, 'deleted')
  await assert.rejects(repo.accept(id))
})

test('shares photo chat, requires two different approvals, reserves and completes both items', async () => {
  const name = database()
  const repo = makeDemo(name)
  const { a, b, id } = await createPair(repo)
  await repo.sendMessage(id, '  Meet at the library? ')
  await repo.sendMessage(id, '', 'data:image/jpeg;base64,AA==')
  await repo.accept(id)
  await repo.accept(id)
  await assert.rejects(repo.complete(id))
  const half = await waitFor(repo)
  assert.equal(half.matches[0].status, 'pending')
  assert.deepEqual(half.matches[0].accepted, ['alice'])
  assert.ok(half.listings.every((item) => item.status === 'active'))

  const min = makeDemo(name)
  const incoming = await waitFor(min)
  assert.equal(incoming.messages[0].text, 'Meet at the library?')
  assert.equal(incoming.messages[1].senderId, 'alice')
  assert.equal(incoming.messages[1].photo, 'data:image/jpeg;base64,AA==')
  await min.accept(id)
  await min.sendMessage(id, 'See you at 4!')
  const confirmed = await waitFor(repo)
  assert.equal(confirmed.matches[0].status, 'confirmed')
  assert.ok(confirmed.listings.every((item) => item.status === 'reserved' && item.swapId === id))
  await assert.rejects(min.deleteListing(a))
  await assert.rejects(repo.saveListing(headphones, b))
  await assert.rejects(min.decline(id))
  await repo.complete(id)
  await min.complete(id)
  const complete = await waitFor(min)
  assert.equal(complete.matches[0].status, 'completed')
  assert.ok(complete.listings.every((item) => item.status === 'swapped'))
  await assert.rejects(repo.sendMessage(id, 'Late message'))
  await assert.rejects(min.complete(id))
})

test('each participant can rate a completed swap exactly once, including simultaneous submissions', async () => {
  const name = database()
  const alice = makeDemo(name)
  const min = makeDemo(name)
  const { id } = await createPair(alice)
  await assert.rejects(alice.rate(id, 5))
  await min.accept(id)
  await alice.accept(id)
  await assert.rejects(min.rate(id, 4))
  await min.complete(id)
  await alice.complete(id)
  for (const stars of [0, 6, 2.5, NaN]) await assert.rejects(alice.rate(id, stars))
  const results = await Promise.allSettled([min.rate(id, 5), makeDemo(name).rate(id, 5)])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  await assert.rejects(min.rate(id, 2))
  await alice.rate(id, 1)
  const ben = makeDemo(name)
  await ben.switchUser!('ben')
  await assert.rejects(ben.rate(id, 3))
  assert.deepEqual((await waitFor(ben)).ratings, [
    { matchId: id, fromId: 'min', toId: 'alice', stars: 5 },
    { matchId: id, fromId: 'alice', toId: 'min', stars: 1 },
  ])
  await min.reset!()
  assert.deepEqual(await waitFor(min), blank())
})

test('competing confirmations in separate clients cannot double-book a listing', async () => {
  const name = database()
  const min = makeDemo(name)
  const alice = makeDemo(name)
  const ben = makeDemo(name)
  const a = await min.saveListing(bottle)
  await alice.switchUser!('alice')
  await ben.switchUser!('ben')
  const b = await alice.saveListing(headphones)
  const c = await ben.saveListing(headphones)
  const ab = matchId(a, b)
  const ac = matchId(a, c)
  await min.accept(ab)
  await min.accept(ac)
  const results = await Promise.allSettled([alice.accept(ab), ben.accept(ac)])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  const state = await waitFor(min)
  const winner = state.matches.find((m) => m.status === 'confirmed')!
  assert.equal(state.matches.filter((m) => m.status === 'cancelled').length, 1)
  assert.equal(state.listings.filter((item) => item.swapId === winner.id).length, 2)
  assert.equal(state.listings.filter((item) => item.status === 'active').length, 1)
})

test('updates another demo client in real time and keeps identities and private conversations separate', async () => {
  const name = database()
  const alice = makeDemo(name)
  const { id } = await createPair(alice)
  const min = makeDemo(name)
  const updated = waitFor(min, (state) => state.messages.length > 0)
  const sent = waitFor(alice, (state) => state.messages.length > 0)
  await alice.sendMessage(id, 'Hi Min!')
  assert.equal((await sent).uid, 'alice')
  const received = await updated
  assert.equal(received.uid, 'min')
  assert.equal(received.messages[0].text, 'Hi Min!')
  await min.switchUser!('ben')
  const other = await waitFor(min)
  assert.deepEqual(other.matches, [])
  assert.deepEqual(other.messages, [])
  await assert.rejects(min.sendMessage(id, 'Hi'))
  await assert.rejects(min.accept(id))
  await assert.rejects(min.decline(id))
  await assert.rejects(min.complete(id))
})

test('validates input, stores profile preferences and supports a fresh demo reset', async () => {
  const repo = makeDemo()
  await assert.rejects(repo.saveListing({ ...bottle, wants: [] }))
  await assert.rejects(repo.saveListing({ ...bottle, photo: '' }))
  await assert.rejects(repo.upload(new Blob(['not an image']), 'items'))
  await assert.rejects(repo.editProfile({ name: '' }))
  await assert.rejects(repo.switchUser!('missing'))
  const { id } = await createPair(repo)
  await assert.rejects(repo.sendMessage(id, '   '))
  await repo.editProfile({ name: 'Alice', location: 'Portland', notifyMatches: false })
  const state = await waitFor(repo)
  assert.equal(state.profiles.find((p) => p.id === 'alice')?.notifyMatches, false)
  await repo.reset!()
  assert.deepEqual(await waitFor(repo), blank())
})

test('exact-only wants notify the targeted owner and keep the picker private', async () => {
  const name = database()
  const alice = makeDemo(name)
  const min = makeDemo(name)
  await alice.switchUser!('alice')
  const target = await alice.saveListing(headphones)
  const other = await alice.saveListing(headphones)
  const incoming = waitFor(alice, (state) => state.matches.length > 0)
  const input = { ...offer('Toy'), wantedItemIds: [target, target] }
  const mine = await min.saveListing(input)
  const id = matchId(mine, target)
  const snapshot = await incoming
  assert.equal(snapshot.matches.length, 1)
  assert.equal(snapshot.matches[0].id, id)
  assert.equal(snapshot.matches[0].requestedBy, 'min')
  assert.deepEqual(snapshot.matches[0].accepted, [])
  assert.equal(snapshot.listings.find((l) => l.id === mine)?.wantedItemIds, undefined)
  assert.deepEqual((await waitFor(min)).listings.find((l) => l.id === mine)?.wantedItemIds, [target])

  await alice.saveListing({ ...headphones, description: 'Like new' }, target)
  await min.saveListing(offer('Toy'), mine)
  await alice.sendMessage(id, 'Interested!')
  const updated = (await waitFor(alice)).matches[0]
  await assert.rejects(alice.accept(id, snapshot.matches[0].revision), /offer changed/)
  await alice.accept(id, updated.revision)
  await assert.rejects(alice.complete(id))
  await min.accept(id, updated.revision)
  await min.complete(id)
  await alice.complete(id)
  const complete = await waitFor(alice)
  assert.equal(complete.listings.find((item) => item.id === other)?.status, 'active')
  assert.equal(complete.matches[0].status, 'completed')
  await assert.rejects(alice.request(other, mine))
})

test('a declined request can reopen without duplicate pairs, stale approvals or accidental retries', async () => {
  const repo = makeDemo()
  const { a, b, id } = await createPair(repo)
  await repo.decline(id)
  assert.equal(await repo.request(b, a), id)
  const retry = (await waitFor(repo)).matches[0]
  await repo.accept(id, retry.revision)
  await repo.switchUser!('min')
  await repo.decline(id)
  await repo.saveListing({ ...bottle, condition: 'Fair' }, a)
  await repo.switchUser!('alice')
  await repo.saveListing({ ...headphones, description: 'Great sound' }, b)
  assert.equal((await waitFor(repo)).matches[0].status, 'declined')
  assert.equal(await repo.request(b, a), id)
  const reopened = await waitFor(repo)
  assert.equal(reopened.matches.length, 1)
  assert.equal(reopened.matches[0].status, 'pending')
  assert.equal(reopened.matches[0].requestedBy, 'alice')
  assert.deepEqual(reopened.matches[0].accepted, [])
  await assert.rejects(repo.accept(id, retry.revision), /offer changed/)
  await repo.accept(id, reopened.matches[0].revision)
  assert.equal(await repo.request(b, a), id)
  assert.deepEqual((await waitFor(repo)).matches[0].accepted, ['alice'])
})

test('Explore requests leave other pairs untouched, reject invalid targets and cancel on removal', async () => {
  const repo = makeDemo()
  const { a, b, id } = await createPair(repo)
  const book = await repo.saveListing(offer('Book', 'Keyboard'))
  await repo.switchUser!('min')
  const plant = await repo.saveListing(offer('Plant', 'Mug'))
  await repo.accept(id)
  const request = await repo.request(a, book)
  await assert.rejects(repo.request(b, plant))
  await assert.rejects(repo.request(a, plant))
  await assert.rejects(repo.request(a, 'missing'))
  await assert.rejects(repo.saveListing({ ...bottle, wantedItemIds: [plant] }, a))
  const state = await waitFor(repo)
  assert.equal(state.matches.length, 2)
  assert.deepEqual(state.matches.find((m) => m.id === id)?.accepted, ['min'])
  assert.deepEqual(state.listings.find((item) => item.id === a)?.wantedItemIds, [book])
  await repo.saveListing({ ...bottle, wantedItemIds: [] }, a)
  await assert.rejects(repo.accept(request))
  assert.equal(await repo.request(a, book), request)
  await repo.switchUser!('alice')
  await repo.deleteListing(book)
  await repo.switchUser!('min')
  await assert.rejects(repo.request(a, book))
  await assert.rejects(repo.saveListing({ ...bottle, wantedItemIds: [book] }, a))
  await assert.rejects(repo.sendMessage(request, 'Hi'))
  assert.equal((await waitFor(repo)).matches.find((m) => m.id === request)?.status, 'cancelled')
})
