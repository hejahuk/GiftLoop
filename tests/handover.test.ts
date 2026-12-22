import { test } from 'node:test'
import assert from 'node:assert/strict'
import { swapDatabase } from './shared-db'
test('loop receipts, owner codes, stale handovers and partial cancellation', async (t) => {
  const { db, person, act, view, save, as } = await swapDatabase(t, 20)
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
  const meet = async (uid: string, op: string, extra: object = {}) => {
    await as(uid)
    return (
      await db.query<{ s: string }>('select public.giftloop_meet($1,$2::jsonb) s', [
        op,
        JSON.stringify({ id, ...extra }),
      ])
    ).rows[0].s
  }
  await assert.rejects(meet(a, 'arrive'))
  await act(b, 'accept', { id })
  await act(c, 'accept', { id })
  const items = (await view(a)).matches[0].itemIds
  await assert.rejects(meet(other, 'code'))
  await assert.rejects(meet(a, 'schedule', { place: 'Park', time: 1 }))
  await meet(a, 'schedule', { place: 'Main Library', time: Date.now() + 600000 })
  await meet(c, 'arrive')
  const old = await meet(b, 'code')
  await db.exec("reset role;update giftloop.exchange_codes set expires_at=now()-interval '1 second'")
  await assert.rejects(meet(a,'verify',{code:old}))
  const code = await meet(b, 'code')
  await assert.rejects(meet(c, 'verify', { code }))
  await meet(a, 'verify', { code })
  await assert.rejects(meet(a, 'verify', { code }))
  await assert.rejects(act(a, 'complete', { id }))
  await assert.rejects(meet(a, 'receipt', { items: [items[0]] }))
  await assert.rejects(meet(a, 'receipt', { items, revision: 4 }))
  await meet(a, 'receipt', { items })
  await meet(a, 'receipt', { items })
  await assert.rejects(meet(c, 'cancel'))
  await meet(c, 'receipt', { items })
  const waiting = await view(b)
  assert.equal(waiting.matches[0].receipts?.length, 2)
  assert.ok(waiting.listings.every((i) => i.status === 'reserved'))
  assert.equal(await meet(b, 'receipt', { items }), 'completed')
  assert.ok((await view(a)).listings.every((i) => i.status === 'swapped'))
  await assert.rejects(meet(b, 'receipt', { items }))
})
test('cancel releases both items, dispute freezes a reopened pair', async (t) => {
  const { db, person, act, view, save, as } = await swapDatabase(t, 20)
  const a = await person('A'),
    b = await person('B')
  const left = await save(a, 'Bag', ['Mug']),
    right = await save(b, 'Mug', ['Bag'])
  const id = (await view(a)).matches[0].id
  const run = async (op: string, revision: number) => {
    await as(a)
    return db.query('select public.giftloop_meet($1,$2::jsonb)', [
      op,
      JSON.stringify({ id, revision, reason: 'Item missing', items: [left, right].sort() }),
    ])
  }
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
