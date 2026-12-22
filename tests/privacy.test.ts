import assert from 'node:assert/strict'
import test from 'node:test'
import { swapDatabase } from './shared-db'
test('preferences, block, reports and chat permissions', async (t) => {
  const { db, person, as, view, save, act } = await swapDatabase(t, 17)
  const a = await person('A'),
    b = await person('B'),
    c = await person('C')
  async function personal(user: string, op: string, args: object) {
    await as(user)
    return db.query('select public.giftloop_personal($1,$2::jsonb)', [op, JSON.stringify(args)])
  }
  const left = await save(a, 'Bag', ['Book']),
    right = await save(b, 'Book', ['Bag'])
  await personal(a, 'preferences', { interests: 'private', meetup: 'test', availability: 'Fri' })
  assert.equal((await view(a)).profiles.find((p) => p.id === a)?.interests, 'private')
  assert.ok(!JSON.stringify(await view(b)).includes('private'))
  const id = (await view(a)).matches[0].id
  await act(a, 'message', { id, text: 'hi' })
  const message = (await view(b)).messages[0].id
  await personal(b, 'report', { target: a, message, reason: 'unsafe' })
  await assert.rejects(personal(c, 'report', { target: a, message, reason: 'unsafe' }))
  await assert.rejects(db.query('select * from giftloop.reports'))
  await personal(a, 'block', { target: b })
  assert.equal((await view(b)).listings.length, 1)
  assert.equal((await view(a)).matches[0].status, 'cancelled')
  await assert.rejects(act(b, 'request', { id: right, targetId: left }))
  await assert.rejects(act(a, 'message', { id, text: 'bye' }))
  await personal(a, 'unblock', { target: b })
  assert.equal((await view(b)).listings.length, 2)
})
