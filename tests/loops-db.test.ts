import assert from 'node:assert/strict'
import { test } from 'node:test'
import { swapDatabase } from './shared-db'

test('Spark Firestore three-person loops', async (t) => {
  const { person, act, save, view, fileAllowed, completeAll } = await swapDatabase(t)
  const a = await person('A')
  const b = await person('B', 'guest')
  const c = await person('C')
  const outsider = await person('D')
  const x = await save(a, 'Guitar', ['Phone'])
  const y = await save(b, 'Phone', ['Notebook'])
  const z = await save(c, 'Notebook', ['Guitar'])
  const extra = await save(a, 'Notebook', ['Guitar'])
  const w = await save(outsider, 'Mouse', ['Phone'])
  const loop = async (user: string, ...itemIds: string[]) => {
    const snap = await view(user)
    const itemRevisions = itemIds.map((id) => snap.listings.find((i) => i.id === id)?.revision ?? 1)
    return act(user, 'loop', { itemIds, itemRevisions })
  }
  const get = (user: string, id: string) => view(user).then((s) => s.matches.find((m) => m.id === id)!)

  await t.test(
    'only members with three distinct active owners and a valid directed cycle may propose',
    async () => {
      await assert.rejects(loop('', x, y, z))
      await assert.rejects(loop(outsider, x, y, z))
      await assert.rejects(loop(a, x, y))
      await assert.rejects(loop(a, x, z, y))
      await assert.rejects(loop(a, x, y, x))
      await assert.rejects(loop(a, x, y, extra))
      await assert.rejects(loop(a, x, y, z, w))
      await assert.rejects(loop(a, x, y, crypto.randomUUID()))
      await assert.rejects(loop(a, y, z, x))
      assert.equal((await view(a)).matches.length, 0)
    },
  )

  const id = await loop(a, x, y, z)
  await t.test(
    'the same proposals rotate to one pending exchange without accepting for another user',
    async () => {
      const match = await get(a, id)
      assert.deepEqual(match.accepted, [a])
      assert.equal(match.status, 'pending')
      assert.equal(match.requestedBy, a)
      assert.equal(match.itemIds[0], [x, y, z].sort()[0])
      for (const [participant, mine, next] of [
        [a, x, y],
        [b, y, z],
        [c, z, x],
      ]) {
        const position = match.userIds.indexOf(participant)
        assert.equal(match.itemIds[position], mine)
        assert.equal(match.itemIds[(position + 1) % 3], next)
      }
      assert.equal(await loop(c, z, x, y), id)
      assert.deepEqual(await get(a, id), match)
      assert.equal(await act(a, 'accept', { id }), id)
      assert.deepEqual((await get(a, id)).accepted, [a])
      await assert.rejects(act(outsider, 'accept', { id }))
      await assert.rejects(act(outsider, 'decline', { id }))
      await assert.rejects(act(outsider, 'message', { id, text: 'no' }))
      await assert.rejects(act(a, 'complete', { id }))
    },
  )

  await t.test('three-person chat, photos and read receipts are scoped to participants', async () => {
    const photo = c + '/chats/' + id + '/' + crypto.randomUUID() + '.jpg'
    assert.equal(await fileAllowed(c, photo), true)
    assert.equal(await fileAllowed(a, photo), true)
    assert.equal(await fileAllowed(outsider, photo), false)
    await act(c, 'message', { id, text: 'Meet at noon', photo })
    await act(b, 'read', { key: id })
    assert.ok((await view(b)).seen?.[id])
    for (const member of [a, b, c]) {
      assert.equal((await view(member)).messages[0].senderId, c)
    }
    const other = await view(outsider)
    assert.equal(other.matches.length, 0)
    assert.equal(other.messages.length, 0)
  })

  await t.test(
    'edits cancel pending loops, only an explicit new proposal revives one, and a decline is final',
    async () => {
      await act(b, 'accept', { id })
      assert.equal((await get(a, id)).status, 'pending')
      await save(a, 'Guitar', ['Phone'], x)
      const matchAfterEdit = await get(c, id)
      assert.equal(matchAfterEdit.status, 'cancelled')
      assert.deepEqual(matchAfterEdit.accepted, [])
      assert.equal(await loop(b, y, z, x), id)
      assert.deepEqual((await get(a, id)).accepted, [b])
      await act(c, 'decline', { id, revision: (matchAfterEdit.revision ?? 1) + 1 })
      await assert.rejects(loop(a, x, y, z))
      await assert.rejects(act(b, 'message', { id, text: 'reopen' }))
      await assert.rejects(act(a, 'accept', { id, revision: (matchAfterEdit.revision ?? 1) + 1 }))
      assert.equal((await get(a, id)).status, 'declined')
      assert.ok((await view(a)).listings.every((i) => i.status === 'active'))
    },
  )

  await t.test(
    'competing direct swaps and loops cannot reserve any item twice, in either order',
    async () => {
      const next = await save(a, 'Guitar', ['Phone'])
      const other = await save(c, 'Notebook', ['Guitar'])
      const winner = await loop(a, next, y, z)
      const loser = await loop(a, next, y, other)
      const direct = await act(outsider, 'request', { id: w, targetId: next })
      await act(outsider, 'accept', { id: direct })
      await act(c, 'accept', { id: winner })
      assert.equal((await get(b, winner)).status, 'pending')
      assert.ok((await view(b)).listings.every((i) => i.status === 'active'))
      await act(b, 'accept', { id: winner })
      const state = await view(a)
      const winMatch = await get(a, winner)
      assert.equal(winMatch.status, 'confirmed')
      assert.equal(
        state.listings.filter((i) => i.swapId === winner && i.status === 'reserved').length,
        3,
      )
      for (const lost of [loser, direct]) {
        assert.equal((await get(a, lost)).status, 'cancelled')
        await assert.rejects(act(a, 'accept', { id: lost }))
      }
      await assert.rejects(loop(a, next, y, z))
      await assert.rejects(save(a, 'Guitar', ['Phone'], next))
      await completeAll(winner, [a, b, c], winMatch.itemIds, winMatch.revision)
      assert.equal(
        (await view(c)).listings.filter((i) => i.swapId === winner && i.status === 'swapped').length,
        3,
      )
      for (const [member, supplier] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        await act(member, 'rate', { id: winner, stars: 5 })
        assert.equal((await view(member)).ratings?.[0].toId, supplier)
        await assert.rejects(act(member, 'rate', { id: winner, stars: 1 }))
      }
      const phone = await save(b, 'Phone', ['Notebook'])
      const second = await loop(a, x, phone, other)
      const pair = await act(outsider, 'request', { id: w, targetId: phone })
      await act(b, 'accept', { id: second })
      await act(outsider, 'accept', { id: pair })
      await act(b, 'accept', { id: pair })
      await assert.rejects(act(c, 'accept', { id: second }))
      assert.equal((await get(c, second)).status, 'cancelled')
      assert.equal((await get(b, pair)).status, 'confirmed')
    },
  )
})
