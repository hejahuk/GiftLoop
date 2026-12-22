import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Snapshot } from '../src/data/types'

test('Supabase migration, isolated data, realtime signals and conflicting approvals', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(`
 create role anon; create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
 create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);
 create publication supabase_realtime;
 `)
  await db.exec(readFileSync('supabase/migrations/001_giftloop.sql', 'utf8'))
  const [a, b, c] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()]
  async function as(uid: string) {
    await db.query("select set_config('test.uid',$1,false)", [uid])
  }
  async function act(op: string, args: object = {}) {
    return (
      await db.query<{ id: string }>('select public.giftloop_act($1,$2::jsonb) id', [
        op,
        JSON.stringify(args),
      ])
    ).rows[0].id
  }
  async function snapshot() {
    return (await db.query<{ s: Snapshot }>('select public.giftloop_snapshot() s')).rows[0].s
  }
  for (const id of [a, b, c]) await db.query('insert into auth.users values($1)', [id])
  await db.exec('set role authenticated')
  for (const uid of [a, b, c]) {
    await as(uid)
    await act('init', { name: 'Test' })
  }
  await assert.rejects(db.query('select * from giftloop.people'))
  function list(uid: string, category: string, wants: string[], id?: string, wantedItemIds?: string[]) {
    return act('save', {
      id,
      category,
      wants,
      wantedItemIds,
      name: category,
      condition: 'Good',
      description: '',
      photo: uid + '/items/' + crypto.randomUUID() + '.jpg',
    })
  }
  await as(a)
  const item = await list(a, 'Water bottle', ['Keyboard', 'Book', 'Headphones'])
  await list(a, 'Headphones', ['Water bottle'])
  assert.equal((await snapshot()).matches.length, 0)
  await as(b)
  await list(b, 'Headphones', ['Water bottle'])
  const id = (await snapshot()).matches[0].id
  await act('message', { id, text: 'Hi' })
  // Upgrade a populated 001 database, including an active pair and its conversation.
  await db.exec('reset role')
  await db.exec(readFileSync('supabase/migrations/002_explore.sql', 'utf8'))
  await db.exec('set role authenticated')
  assert.deepEqual((await snapshot()).listings.find((i) => i.ownerId === b)?.wantedItemIds, [])
  assert.equal((await snapshot()).matches[0].id, id)
  await act('decline', { id })
  await assert.rejects(act('accept', { id }))
  await as(a)
  await list(a, 'Water bottle', ['Headphones'], item)
  await act('accept', { id })
  await assert.rejects(act('accept', { id }))
  await as(c)
  assert.equal((await snapshot()).messages.length, 0)
  await assert.rejects(act('message', { id, text: 'No' }))
  await assert.rejects(act('delete', { id: item }))
  await list(c, 'Headphones', ['Water bottle'])
  const rival = (await snapshot()).matches[0].id
  await act('accept', { id: rival })
  await as(b)
  await act('accept', { id })
  await as(a)
  await assert.rejects(act('accept', { id: rival }))
  await act('complete', { id })
  await act('rate', { id, stars: 4 })
  await assert.rejects(act('rate', { id, stars: 2 }))
  await act('read', { key: 'alerts' })
  const state = await snapshot()
  assert.ok(state.seen?.alerts)
  assert.equal(state.messages[0].text, 'Hi')
  assert.equal(state.listings.filter((i) => i.status === 'swapped').length, 2)
  assert.equal(state.profiles.find((p) => p.id === b)?.ratingTotal, 4)
  assert.equal((await db.query('select * from public.giftloop_updates')).rows.length, 1)

  const revision = async (table: 'giftloop_updates' | 'giftloop_catalog') =>
    (await db.query<{ revision: string }>(`select revision from public.${table}`)).rows[0].revision

  await t.test(
    'Explore shows active items and public owner data, and exact requests stay private',
    async () => {
      await as(b)
      const before = await revision('giftloop_catalog')
      const first = await list(b, 'Guitar', ['Helmet'])
      const second = await list(b, 'Guitar', ['Helmet'])
      const signal = await revision('giftloop_updates')
      await as(a)
      assert.notEqual(await revision('giftloop_catalog'), before)
      await assert.rejects(db.query('update public.giftloop_catalog set revision=gen_random_uuid()'))
      const visible = await snapshot()
      assert.equal(visible.listings.filter((i) => i.category === 'Guitar').length, 2)
      assert.equal(
        visible.matches.some((m) => m.itemIds.includes(first)),
        false,
      )
      await assert.rejects(list(a, 'Mug', [], undefined, []))
      await assert.rejects(list(a, 'Mug', ['Puzzle'], undefined, [crypto.randomUUID()]))
      await assert.rejects(list(a, 'Mug', [], undefined, [item]))
      const offer = await list(a, 'Mug', [], undefined, [first, first])
      await assert.rejects(list(a, 'Toy', [], undefined, [offer]))
      await assert.rejects(act('request', { id: offer, targetId: offer }))
      const saved = await snapshot()
      assert.deepEqual(saved.listings.find((i) => i.id === offer)?.wantedItemIds, [first])
      const requests = saved.matches.filter((m) => m.itemIds.includes(offer))
      assert.equal(requests.length, 1)
      const request = requests[0]
      assert.ok(request.itemIds.includes(first))
      assert.equal(request.requestedBy, a)
      assert.equal(request.status, 'pending')
      assert.deepEqual(request.accepted, [])
      await act('message', { id: request.id, text: 'Swap?' })

      await as(c)
      const observer = await snapshot()
      const owner = observer.profiles.find((p) => p.id === b)!
      assert.ok(owner)
      assert.equal('notifyMatches' in owner, false)
      assert.equal('notifyMessages' in owner, false)
      assert.equal('seen' in owner, false)
      assert.equal('wantedItemIds' in observer.listings.find((i) => i.id === offer)!, false)
      assert.equal(
        observer.matches.some((m) => m.id === request.id),
        false,
      )
      assert.equal(observer.messages.length, 0)
      await assert.rejects(act('accept', { id: request.id }))
      await assert.rejects(act('request', { id: offer, targetId: first }))

      await as(b)
      assert.notEqual(await revision('giftloop_updates'), signal)
      assert.equal((await snapshot()).matches.find((m) => m.id === request.id)?.requestedBy, a)
      // Editing the receiver's item keeps inbound interest even without reciprocity.
      await list(b, 'Guitar', ['Helmet'], first)
      await act('accept', { id: request.id })
      await as(a)
      assert.equal((await snapshot()).matches.find((m) => m.id === request.id)?.status, 'pending')
      await act('decline', { id: request.id })
      await list(a, 'Mug', [], offer) // Previous clients omit wantedItemIds
      const declined = await snapshot()
      assert.equal(declined.matches.find((m) => m.id === request.id)?.status, 'declined')
      assert.deepEqual(declined.listings.find((i) => i.id === offer)?.wantedItemIds, [first])
      const catalog = await revision('giftloop_catalog')
      assert.equal(await act('request', { id: offer, targetId: first }), request.id)
      assert.equal(await revision('giftloop_catalog'), catalog)
      const again = (await snapshot()).matches.find((m) => m.id === request.id)!
      assert.equal(again.status, 'pending')
      assert.deepEqual(again.accepted, [])
      await act('accept', { id: request.id })
      const competing = await act('request', { id: offer, targetId: second })
      assert.equal(await act('request', { id: offer, targetId: first }), request.id)
      assert.deepEqual((await snapshot()).matches.find((m) => m.id === request.id)?.accepted, [a])
      await as(b)
      await act('accept', { id: request.id })
      const result = await snapshot()
      assert.equal(result.matches.find((m) => m.id === competing)?.status, 'cancelled')
      assert.equal(result.matches.find((m) => m.id === request.id)?.status, 'confirmed')
      assert.equal(result.listings.filter((i) => i.swapId === request.id).length, 2)
      await assert.rejects(act('request', { id: second, targetId: offer }))
      await as(c)
      assert.ok(!(await snapshot()).listings.some((i) => i.id === offer || i.id === first))
    },
  )

  await t.test(
    'Removing an exact want cancels a one-sided pair and a fresh selection reopens it',
    async () => {
      await as(c)
      const targetId = await list(c, 'Desk lamp', ['Bicycle'])
      await as(a)
      const listing = await list(a, 'Notebook', ['Toy'], undefined, [targetId])
      const pair = (await snapshot()).matches.find((m) => m.itemIds.includes(listing))!
      await list(a, 'Notebook', ['Toy'], listing, [])
      await assert.rejects(act('accept', { id: pair.id }))
      await list(a, 'Notebook', ['Toy'], listing, [targetId])
      assert.equal((await snapshot()).matches.find((m) => m.id === pair.id)?.status, 'pending')
      await as(c)
      await act('delete', { id: targetId })
      await as(a)
      await assert.rejects(act('request', { id: listing, targetId }))
      assert.equal((await snapshot()).matches.find((m) => m.id === pair.id)?.status, 'cancelled')
    },
  )
})
