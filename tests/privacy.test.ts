import assert from 'node:assert/strict'
import test from 'node:test'
import { swapDatabase } from './shared-db'

test('preferences, block, reports and chat permissions', async (t) => {
  const { person, view, save, act, personal, store } = await swapDatabase(t)
  const a = await person('A'),
    b = await person('B'),
    c = await person('C')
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
  assert.equal(store.inspect().reports.size, 1)
  await personal(a, 'block', { target: b })
  assert.equal((await view(b)).listings.length, 1)
  assert.equal((await view(a)).matches[0].status, 'cancelled')
  await assert.rejects(act(b, 'request', { id: right, targetId: left }))
  await assert.rejects(act(a, 'message', { id, text: 'bye' }))
  await personal(a, 'unblock', { target: b })
  assert.equal((await view(b)).listings.length, 2)
})
