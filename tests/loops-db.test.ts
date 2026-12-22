import assert from 'node:assert/strict'
import { test } from 'node:test'
import { swapDatabase } from './shared-db'

test('Supabase three-person loops', async (t) => {
  const { db, as, person, act, save, view } = await swapDatabase(t)
  const a = await person('A')
  const b = await person('B', 'guest')
  const c = await person('C')
  const outsider = await person('D')
  const emma = await person('emma', 'demo')
  const daniel = await person('daniel', 'demo')
  const alex = await person('alex', 'demo')
  await person('priya', 'demo')
  const x = await save(a, 'Guitar', ['Phone'])
  const y = await save(b, 'Phone', ['Notebook'])
  const z = await save(c, 'Notebook', ['Guitar'])
  const extra = await save(a, 'Notebook', ['Guitar'])
  const w = await save(outsider, 'Mouse', ['Phone'])
  const loop = (user: string, ...itemIds: string[]) => act(user, 'loop', { itemIds })
  const get = (user: string, id: string) => view(user).then((s) => s.matches.find((m) => m.id === id)!)
  async function file(user: string, path: string, write = false) {
    await as(user)
    return (
      await db.query<{ ok: boolean }>('select public.giftloop_file_allowed($1,$2) ok', [path, write])
    ).rows[0].ok
  }
  await t.test(
    'only members with three distinct active owners and a valid directed cycle may propose',
    async () => {
      await db.exec('set role anon')
      await assert.rejects(db.query('select public.giftloop_snapshot_v2()'), /permission denied/)
      await as(a)
      await assert.rejects(
        db.query("select giftloop.exchange_action(auth.uid(),'loop','{}')"),
        /permission denied/,
      )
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
      await assert.rejects(act(a, 'accept', { id }))
      await assert.rejects(act(outsider, 'accept', { id }))
      await assert.rejects(act(outsider, 'decline', { id }))
      await assert.rejects(act(outsider, 'message', { id, text: 'no' }))
      await assert.rejects(act(a, 'complete', { id }))
    },
  )
  await t.test(
    'three-person chat, photos and read receipts are scoped to participants and hidden on legacy clients',
    async () => {
      const photo = c + '/chats/' + id + '/' + crypto.randomUUID() + '.jpg'
      assert.equal(await file(c, photo, true), true)
      assert.equal(await file(a, photo), true)
      assert.equal(await file(b, photo, true), false)
      assert.equal(await file(outsider, photo), false)
      await act(c, 'message', { id, text: 'Meet at noon', photo })
      await act(b, 'read', { key: id })
      assert.ok((await view(b)).seen?.[id])
      for (const member of [a, b, c]) {
        assert.equal((await view(member)).messages[0].senderId, c)
        const previous = await view(member, true)
        assert.equal(previous.matches.length, 0)
        assert.equal(previous.messages.length, 0)
      }
      const other = await view(outsider)
      assert.equal(other.matches.length, 0)
      assert.equal(other.messages.length, 0)
    },
  )
  await t.test(
    'edits cancel pending loops, only an explicit new proposal revives one, and a decline is final',
    async () => {
      await act(b, 'accept', { id })
      assert.equal((await get(a, id)).status, 'pending')
      await save(a, 'Guitar', ['Phone'], x)
      assert.equal((await get(c, id)).status, 'cancelled')
      assert.deepEqual((await get(c, id)).accepted, [])
      assert.equal(await loop(b, y, z, x), id)
      assert.deepEqual((await get(a, id)).accepted, [b])
      await act(c, 'decline', { id })
      await assert.rejects(loop(a, x, y, z))
      await assert.rejects(act(b, 'message', { id, text: 'reopen' }))
      await assert.rejects(act(a, 'accept', { id }))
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
      assert.equal((await get(a, winner)).status, 'confirmed')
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
      await act(b, 'complete', { id: winner })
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
  await t.test(
    'demo and regular users cannot mix, and a demo reset preserves regular history',
    async () => {
      const first = await save(emma, 'Guitar', ['Phone'])
      const middle = await save(daniel, 'Phone', ['Notebook'])
      const last = await save(alex, 'Notebook', ['Guitar'])
      await assert.rejects(loop(a, x, middle, last))
      await assert.rejects(loop(emma, first, middle, extra))
      const demo = await loop(emma, first, middle, last)
      await act(alex, 'message', { id: demo, text: 'demo only' })
      const genuine = await view(b)
      assert.ok(!genuine.matches.some((m) => m.id === demo))
      assert.ok(!genuine.listings.some((i) => i.id === last))
      await db.exec("reset role;select giftloop.reset_demo('fresh')")
      assert.deepEqual(await view(b), genuine)
      assert.equal((await view(emma)).messages.length, 0)
      assert.equal((await view(alex)).matches.length, 0)
    },
  )
})
