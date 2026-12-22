import assert from 'node:assert/strict'
import { test } from 'node:test'
import { swapDatabase } from './shared-db'

test('changing a two-person offer is atomic and requires fresh approvals', async (t) => {
  const { person, act, save, view } = await swapDatabase(t, 7)
  const a = await person('A')
  const b = await person('B', 'guest')
  const c = await person('C')
  const demo = await person('emma', 'demo')
  const mine = await save(a, 'Guitar', ['Phone'])
  const theirs = await save(b, 'Phone', ['Guitar', 'Notebook'])
  const notebook = await save(c, 'Notebook', ['Guitar'])
  const alternative = await save(a, 'Mouse', ['Desk'])
  const other = await save(a, 'Phone', ['Guitar'])
  const wrong = await save(demo, 'Phone', ['Guitar'])
  const swap = (user: string, id: string, offerId: string) => act(user, 'counter', { id, offerId })
  const get = (user: string, id: string) =>
    view(user).then((data) => data.matches.find((m) => m.id === id)!)
  const id = (await view(a)).matches[0].id
  await act(a, 'message', { id, text: 'First conversation' })
  await act(b, 'accept', { id })
  const old = await get(a, id)
  await t.test(
    'rejects outsiders, self-replacements, inactive listings and loops without closing any original match',
    async () => {
      const deleted = await save(a, 'Mug', ['Desk'])
      await act(a, 'delete', { id: deleted })
      for (const invalid of [mine, theirs, notebook, wrong, crypto.randomUUID(), deleted]) {
        await assert.rejects(swap(a, id, invalid))
      }
      await assert.rejects(swap(c, id, notebook))
      await assert.rejects(swap(demo, id, wrong))
      const group = await act(a, 'loop', { itemIds: [mine, theirs, notebook] })
      await assert.rejects(swap(a, group, alternative))
      assert.deepEqual(await get(a, id), old)
      assert.equal((await get(a, group)).status, 'pending')
    },
  )
  await t.test(
    'an already pending alternative cannot displace the original or silently inherit approvals',
    async () => {
      const pending = await act(b, 'request', { id: theirs, targetId: other })
      await act(a, 'accept', { id: pending })
      await assert.rejects(swap(a, id, other))
      assert.deepEqual(await get(a, id), old)
      assert.deepEqual((await get(a, pending)).accepted, [a])
      await act(b, 'decline', { id: pending })
      assert.equal(await swap(a, id, other), pending)
      const replacement = await get(b, pending)
      assert.equal(replacement.status, 'pending')
      assert.deepEqual(replacement.accepted, [])
      assert.equal(replacement.requestedBy, a)
      assert.equal((await get(a, id)).status, 'declined')
      await assert.rejects(act(a, 'accept', { id }))
      await assert.rejects(swap(a, id, alternative))
      assert.deepEqual((await view(a)).listings.find((i) => i.id === other)?.wantedItemIds, [theirs])
    },
  )
  await t.test(
    'a new offer creates a separate thread, preserves old messages and can still be accepted by both parties',
    async () => {
      const active = (await view(a)).matches.find(
        (m) => m.itemIds.includes(other) && m.itemIds.includes(theirs),
      )!
      const replacement = await swap(a, active.id, alternative)
      const match = await get(b, replacement)
      assert.deepEqual(new Set(match.itemIds), new Set([alternative, theirs]))
      assert.equal(match.status, 'pending')
      assert.deepEqual(match.accepted, [])
      assert.ok((await view(a)).listings.every((i) => i.status === 'active'))
      await assert.rejects(act(b, 'message', { id, text: 'Closed' }))
      await act(b, 'message', { id: replacement, text: 'New conversation' })
      assert.deepEqual(
        (await view(a)).messages.map((m) => [m.matchId, m.text]),
        [
          [id, 'First conversation'],
          [replacement, 'New conversation'],
        ],
      )
      await act(b, 'accept', { id: replacement })
      assert.equal((await get(a, replacement)).status, 'pending')
      await act(a, 'accept', { id: replacement })
      assert.equal((await get(b, replacement)).status, 'confirmed')
      await assert.rejects(swap(a, replacement, mine))
      assert.equal((await view(a)).listings.find((i) => i.id === mine)?.status, 'active')
    },
  )
})
