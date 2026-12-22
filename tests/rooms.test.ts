import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { swapDatabase } from './shared-db'
import type { Room, Summary } from '../src/plaza/room'
async function event(t: TestContext) {
  const store = await swapDatabase(t, 21)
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
        JSON.stringify({ code, plan, ...args }),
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
  await assert.rejects(act(b, 'get'), /Join/)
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
