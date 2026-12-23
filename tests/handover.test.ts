import { test } from 'node:test'
import assert from 'node:assert/strict'
import { swapDatabase } from './shared-db'

test('loop receipts, owner codes, stale handovers and partial cancellation', async (t) => {
  const { person, act, view, save, meet, advanceMs } = await swapDatabase(t)
  const a = await person('A'),
    b = await person('B'),
    c = await person('C'),
    other = await person('X')
  const itemIds = [
    await save(a, 'Laptop', ['Mug']),
    await save(b, 'Mug', ['Book']),
    await save(c, 'Book', ['Laptop']),
  ]
  const id = await act(a, 'loop', { itemIds })
  const runMeet = (uid: string, op: string, extra: Record<string, unknown> = {}) =>
    meet(uid, op, { id, ...extra })

  await assert.rejects(runMeet(a, 'arrive'))
  await act(b, 'accept', { id })
  await act(c, 'accept', { id })
  const items = (await view(a)).matches[0].itemIds
  await assert.rejects(runMeet(other, 'code'))
  await assert.rejects(runMeet(a, 'schedule', { place: 'Park', time: 1 }))
  await runMeet(a, 'schedule', { place: 'Main Library', time: Date.now() + 600_000 })
  await runMeet(c, 'arrive')
  const old = await runMeet(b, 'code')
  advanceMs(6 * 60_000)
  await assert.rejects(runMeet(a, 'verify', { code: old }))
  const code = await runMeet(b, 'code')
  await assert.rejects(runMeet(c, 'verify', { code }))
  await runMeet(a, 'verify', { code })
  await assert.rejects(runMeet(a, 'verify', { code }))
  await assert.rejects(act(a, 'complete', { id }))
  await assert.rejects(runMeet(a, 'receipt', { items: [items[0]] }))
  await assert.rejects(runMeet(a, 'receipt', { items, revision: 4 }))
  await runMeet(a, 'receipt', { items })
  await runMeet(a, 'receipt', { items })
  await assert.rejects(runMeet(c, 'cancel'))
  await runMeet(c, 'receipt', { items })
  const waiting = await view(b)
  assert.equal(waiting.matches[0].receipts?.length, 2)
  assert.ok(waiting.listings.every((i) => i.status === 'reserved'))
  assert.equal(await runMeet(b, 'receipt', { items }), 'completed')
  assert.ok((await view(a)).listings.every((i) => i.status === 'swapped'))
  await assert.rejects(runMeet(b, 'receipt', { items }))
})

test('cancel releases both items, dispute freezes a reopened pair', async (t) => {
  const { person, act, view, save, meet } = await swapDatabase(t)
  const a = await person('A'),
    b = await person('B')
  const left = await save(a, 'Bag', ['Mug']),
    right = await save(b, 'Mug', ['Bag'])
  const id = (await view(a)).matches[0].id
  const run = (op: string, revision: number) =>
    meet(a, op, { id, revision, reason: 'Item missing', items: [left, right].sort() })

  await act(a, 'accept', { id })
  await act(b, 'accept', { id })
  await run('cancel', 1)
  assert.ok((await view(b)).listings.every((i) => i.status === 'active'))
  await act(a, 'request', { id: left, targetId: right })
  await act(a, 'accept', { id, revision: 2 })
  await act(b, 'accept', { id, revision: 2 })
  await assert.rejects(run('receipt', 1))
  await run('dispute', 2)
  await assert.rejects(run('receipt', 2))
  await assert.rejects(act(a, 'complete', { id }))
  assert.ok((await view(b)).matches[0].disputed)
})
