import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { swapDatabase } from './shared-db'
import type { Room, Summary } from '../src/plaza/room'
async function event(t: TestContext) {
  const store = await swapDatabase(t, 23)
  const { db, as, person } = store
  const a = await person('Mia', 'guest'),
    b = await person('Sam', 'guest'),
    c = await person('Min'),
    d = await person('Ari')
  let code = '',
    plan = 0
  async function act(user: string, op: string, args: object = {}) {
    await as(user)
    const data = (
      await db.query<{ s: Room }>('select public.giftloop_room($1,$2::jsonb) s', [
        op,
        JSON.stringify({ code, plan, village: 2, ...args }),
      ])
    ).rows[0].s
    if (data.code) {
      code = data.code
      plan = data.plan
    }
    return data
  }
  const create = (listed = false, capacity = 3) =>
    act(a, 'create', { name: 'Mia', title: 'Book club', theme: 'campus', capacity, listed })
  const list = async (user: string) =>
    ((await act(user, 'list')) as unknown as { rooms: Summary[] }).rooms
  const join = (id: string, name: string) => act(id, 'join', { name })
  return { ...store, a, b, c, d, act, create, list, join }
}
test('private rooms, moderation, guest access, reconnect, consent, immutable clock and history', async (t) => {
  const { a, b, c, d, act, create, list, join, person, db } = await event(t)
  const first = await create()
  assert.match(first.code, /^[A-F0-9]{8}$/)
  assert.equal(first.host, first.me)
  assert.deepEqual(await list(b), [])
  assert.equal((await list(a))[0].joined, true)
  await assert.rejects(act(b, 'get', { village: 0 }), /Join/)
  await assert.rejects(join(await person('emma', 'demo'), 'Emma'), /guest tab/)
  const sam = await join(b, 'Sam')
  assert.equal((await act(b, 'get')).me, sam.me)
  await assert.rejects(act(b, 'close'), /Only the host/)
  await assert.rejects(join(c, 'sam'), /taken/)
  const min = await join(c, 'Min')
  await assert.rejects(join(d, 'Ari'), /full/)
  await act(a, 'offer', { gift: 'First' })
  await act(b, 'offer', { gift: 'Second' })
  await act(c, 'offer', { gift: 'Third' })
  await assert.rejects(act(a, 'pick', { wants: [first.me] }), /distinct/)
  await assert.rejects(act(a, 'pick', { wants: [sam.me, sam.me] }), /distinct/)
  await act(a, 'pick', { wants: [sam.me] })
  const partial = await act(b, 'pick', { wants: [min.me] })
  assert.deepEqual(partial.from, {})
  const ready = await act(c, 'pick', { wants: [first.me] })
  assert.deepEqual(ready.from, { [first.me]: sam.me, [sam.me]: min.me, [min.me]: first.me })
  await assert.rejects(act(a, 'ready', { ready: true, plan: partial.plan }), /changed/)
  await act(a, 'ready', { ready: true })
  await act(b, 'ready', { ready: true })
  await assert.rejects(act(a, 'start'), /confirm/)
  const changed = await act(c, 'offer', { gift: 'Replacement' })
  assert.deepEqual(changed.from, {})
  assert.ok(changed.people.every((p) => !p.ready))
  await act(b, 'pick', { wants: [min.me] })
  for (const user of [a, b, c]) await act(user, 'ready', { ready: true })
  const playing = await act(a, 'start')
  assert.ok(playing.start! >= playing.time + 5000)
  assert.equal((await act(b, 'get')).start, playing.start)
  assert.equal(playing.history[0].results[1].gift, 'Replacement')
  await assert.rejects(act(a, 'reset'), /finish/)
  await assert.rejects(act(b, 'offer', { gift: 'Oops' }), /locked/)
  await db.exec("reset role;update giftloop.rooms set starts=now()-interval '60 seconds'")
  const reset = await act(a, 'reset')
  assert.ok(reset.people.every((p) => !p.ready && !p.gift))
  assert.equal(reset.history.length, 1)
  await act(a, 'kick', { seat: sam.me })
  await assert.rejects(join(b, 'Sam'), /removed/)
  await act(a, 'leave')
  assert.equal((await act(c, 'get')).host, min.me)
  await act(c, 'close')
  await assert.rejects(act(c, 'get'), /unavailable/)
})
test('public listings respect blocks, capacity, host timeouts, and private database access', async (t) => {
  const { a, b, c, act, create, list, join, db } = await event(t)
  const open = await create(true, 2)
  assert.equal((await list(b))[0].code, open.code)
  const sam = await join(b, 'Sam')
  await db.exec(
    "reset role;update giftloop.seats set seen=now()-interval '60 seconds' where nickname='Mia'",
  )
  const migrated = await act(b, 'get')
  assert.equal(migrated.host, sam.me)
  await assert.rejects(act(a, 'reset'), /Only the host/)
  await act(b, 'visibility', { listed: false })
  assert.deepEqual(await list(c), [])
  await db.exec('reset role')
  await db.query('update giftloop.people set blocked=array[$1::uuid] where id=$2', [c, a])
  await assert.rejects(join(c, 'Min'), /unavailable/)
  await assert.rejects(db.query('select * from giftloop.seats'), /permission/)
  assert.equal((await db.query('select * from public.giftloop_plaza')).rows.length, 0)
  await act(b, 'close')
})
test('allocate two independent pairs and recalculate on departure', async (t) => {
  const { a, b, c, d, act, create, join } = await event(t)
  const m = [await create(false, 4), await join(b, 'Sam'), await join(c, 'Min'), await join(d, 'Ari')]
  const people = [a, b, c, d]
  for (const [i, id] of people.entries()) await act(id, 'offer', { gift: 'Item ' + i })
  for (const [i, id] of people.entries())
    await act(id, 'pick', { wants: [[1, 2], [0], [3], [2]][i].map((n) => m[n].me) })
  assert.equal(Object.keys((await act(b, 'get')).from).length, 4)
  await act(b, 'leave')
  assert.equal(Object.keys((await act(a, 'get')).from).length, 2)
})

test('walking and preview access use the authenticated seat and stop on removal', async (t) => {
  const { a, b, c, act, create, join, as, db } = await event(t)
  const first = await create()
  assert.deepEqual(await act(b, 'get', { village: 1 }), { joinRequired: true })
  const guest = await join(b, 'Pine')
  assert.equal(guest.people[1].plot, 1)
  const step = async (user: string, x: number) => {
    await as(user)
    return db.query('select public.giftloop_walk($1,$2,0,1)', [first.stream, x])
  }
  await step(b, 3)
  await assert.rejects(step(a, 65), /check constraint/)
  const snapshot = await act(a, 'get')
  assert.equal(snapshot.people[1].step?.x, 3)
  await assert.rejects(step(c, 0), /unavailable/)
  assert.equal((await db.query('select * from public.giftloop_steps')).rows.length, 0)
  await assert.rejects(act(a, 'offer', { gift: 'Kit', image: 'http://example.org' }), /JPEG/)
  const image = 'data:image/jpeg;base64,/9j/eg=='
  const offer = await act(a, 'offer', {
    gift: 'Kit',
    description: 'Has a spare cable',
    condition: 'Good',
    image,
  })
  const photo = async (user: string) => {
    await as(user)
    return (
      await db.query<{ photo: string }>('select public.giftloop_room_image($1,$2,$3) photo', [
        first.stream,
        first.me,
        offer.people[0].image,
      ])
    ).rows[0].photo
  }
  assert.equal(await photo(b), image)
  assert.equal(await photo(c), null)
  await act(b, 'offer', { gift: 'Mug' })
  await act(a, 'pick', { wants: [guest.me] })
  await act(b, 'pick', { wants: [first.me] })
  await act(b, 'ready', { ready: true })
  const edited = await act(a, 'offer', { gift: 'Kit', description: 'No cable', image: 'keep' })
  assert.equal(edited.people[0].description, 'No cable')
  assert.deepEqual(edited.from, {})
  assert.equal(edited.people[1].ready, false)
  await act(a, 'kick', { seat: guest.me })
  assert.equal(await photo(b), null)
  await assert.rejects(step(b, 2), /unavailable/)
  assert.equal((await join(c, 'Sam')).people[1].plot, 1)
})
test('real listings need owner consent and version checks before durable reservation', async (t) => {
  const { a, b, c, act, create, join, save, db, view } = await event(t)
  const camera = await save(a, 'Camera', ['Book', 'Toy', 'Mug'])
  const book = await save(b, 'Book', ['Guitar', 'Toy', 'Mug'])
  const guitar = await save(c, 'Guitar', ['Camera', 'Toy', 'Mug'])
  const seats = [await create(), await join(b, 'Sam'), await join(c, 'Min')]
  await assert.rejects(act(a, 'offer', { listing: book, version: 1 }), /available listings/)
  const users = [a, b, c],
    ids = [camera, book, guitar]
  for (const [i, user] of users.entries())
    await act(user, 'offer', { listing: ids[i], version: 1, gift: 'forged' })
  for (const [i, user] of users.entries()) await act(user, 'pick', { wants: [seats[(i + 1) % 3].me] })
  for (const user of users) await act(user, 'ready', { ready: true })
  const result = await act(a, 'start')
  assert.equal(result.people[0].gift, 'Camera')
  await assert.rejects(act(a, 'arrange', { agree: true, round: result.start }), /Wait for results/)
  await db.exec("reset role; update giftloop.rooms set starts=now()-interval '30 seconds'")
  const round = (await act(a, 'get')).start
  for (const user of [a, b]) await act(user, 'arrange', { agree: true, round })
  assert.equal((await view(a)).listings.find((i) => i.id === camera)?.status, 'active')
  const handover = await act(c, 'arrange', { agree: true, round })
  const trade = handover.people[2].trade
  assert.ok(trade)
  for (const user of users) {
    const state = await view(user)
    const pair = state.matches.find((m) => m.id === trade)!
    assert.equal(pair.status, 'confirmed')
    assert.equal(pair.receipts?.length, 0)
    assert.equal(state.listings.filter((i) => i.swapId === trade).length, 3)
  }
  await act(a, 'close')
  assert.equal((await view(a)).matches.find((m) => m.id === trade)?.status, 'confirmed')
})
test('an edited marketplace item leaves the village and clears decisions before a transfer', async (t) => {
  const { a, act, create, save } = await event(t)
  const camera = await save(a, 'Camera', ['Book', 'Toy', 'Mug'])
  await create()
  await act(a, 'offer', { listing: camera, version: 1 })
  await save(a, 'Headphones', ['Book', 'Toy', 'Mug'], camera)
  const fresh = await act(a, 'get')
  assert.equal(fresh.people[0].gift, '')
  assert.equal(fresh.people[0].listing, undefined)
})

test('screen positions are host controlled and never accept unknown seats', async (t) => {
  const { a, b, act, create, join } = await event(t)
  const host = await create(),
    p = await join(b, 'River')
  const points = { [host.me]: { x: 0.1, y: 0.3, angle: 0 }, [p.me]: { x: 0.8, y: 0.2, angle: 0.12 } }
  await assert.rejects(act(b, 'align', { points }), /Only the host/)
  await assert.rejects(act(a, 'align', { points: { x: points[p.me] } }), /Scan/)
  await assert.rejects(act(a, 'align', { points: { [p.me]: { x: 2, y: 0.3, angle: 0 } } }), /Scan/)
  await act(a, 'align', { points })
  assert.deepEqual((await act(b, 'get')).alignment, points)
  assert.deepEqual((await act(a, 'reset')).alignment, {})
})

test('100 authenticated seats, private movement batches and a full round of ranked swaps', async (t) => {
  const { a, b, act, as, create, join, person, db } = await event(t)
  await assert.rejects(create(true, 101), /check constraint/)
  const host = await create(true, 100)
  assert.deepEqual(await act(b, 'list', { village: 1 }), { rooms: [] })
  await assert.rejects(act(b, 'join', { village: 1, name: 'Old' }), /Update GiftLoop/)
  assert.deepEqual(await act(b, 'get'), { joinRequired: true })
  const users = [a],
    seats = [host.me]
  for (let i = 1; i < 100; i++) {
    const name = 'Player ' + i
    users.push(await person(name, 'guest'))
    seats.push((await join(users[i], name)).me)
  }
  await assert.rejects(join(b, 'Sam'), /full/)
  const full = await act(a, 'get')
  assert.deepEqual(
    full.people.map((p) => p.plot),
    users.map((_, i) => i),
  )
  assert.equal(new Set(seats).size, 100)
  await as(users[99])
  await assert.rejects(
    db.query('select public.giftloop_walk($1,-37,0,1)', [host.stream]),
    /check constraint/,
  )
  await db.query('select public.giftloop_walk($1,-33,29,1)', [host.stream])
  const walkers = async (user: string, since = 0) => {
    await as(user)
    return (
      await db.query<{ seat: string; x: number; stamp: number }>(
        'select * from public.giftloop_walkers($1,$2)',
        [host.stream, since],
      )
    ).rows
  }
  const steps = await walkers(a)
  assert.equal(steps[0].seat, seats[99])
  assert.equal(steps[0].x, -33)
  assert.deepEqual(await walkers(a, steps[0].stamp), [])
  assert.deepEqual(await walkers(users[99]), [])
  await assert.rejects(walkers(b), /unavailable/)
  await act(a, 'kick', { seat: seats[99] })
  await assert.rejects(walkers(users[99]), /unavailable/)
  const incoming = await join(b, 'Sam')
  assert.equal(incoming.people[99].plot, 99)
  assert.deepEqual(await walkers(b), [])
  users[99] = b
  seats[99] = incoming.me

  for (const [i, user] of users.entries()) await act(user, 'offer', { gift: 'Gift ' + i })
  const expected: Record<string, string> = {}
  for (const [i, user] of users.entries()) {
    const wants = [1, 2, 3].map((j) => seats[i - (i % 4) + ((i + j) % 4)])
    await act(user, 'pick', { wants })
    expected[seats[i]] = wants[0]
  }
  assert.deepEqual((await act(a, 'get')).from, expected)
  for (const user of users) await act(user, 'ready', { ready: true })
  const round = await act(a, 'start')
  assert.equal(round.history[0].results.length, 100)
  assert.deepEqual(round.from, expected)
})

test('a single exchange still stops at eight owners even in a larger town', async (t) => {
  const { a, act, create, join, person } = await event(t)
  const users = [a],
    seats = [(await create(false, 100)).me]
  for (let i = 1; i < 9; i++) {
    users.push(await person('Player ' + i))
    seats.push((await join(users[i], 'Player ' + i)).me)
  }
  for (const [i, user] of users.entries()) await act(user, 'offer', { gift: 'Gift ' + i })
  for (const [i, user] of users.entries()) await act(user, 'pick', { wants: [seats[(i + 1) % 9]] })
  assert.deepEqual((await act(a, 'get')).from, {})
  const eight = await act(users[7], 'pick', { wants: [seats[0]] })
  assert.equal(Object.keys(eight.from).length, 8)
  assert.equal(eight.from[seats[7]], seats[0])
  assert.equal(eight.from[seats[8]], undefined)
  const seven = await act(users[6], 'pick', { wants: [seats[0]] })
  assert.equal(Object.keys(seven.from).length, 7)
})
