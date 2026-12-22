import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Listing, Snapshot } from '../src/data/types'

type DemoState = Omit<Snapshot, 'listings'> & {
  demoUsername: string | null
  demoReady: boolean
  listings: Array<Listing & { haveTags: string[]; wantTags: string[] }>
}

test('shared demo accounts use the real engine in an isolated catalog', async (t) => {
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
  for (const version of ['001_giftloop', '002_explore']) {
    await db.exec(readFileSync('supabase/migrations/' + version + '.sql', 'utf8'))
  }
  const [member, other, emma, alex, priya, daniel] = Array.from({ length: 6 }, () =>
    crypto.randomUUID(),
  )
  const demos = { emma, alex, priya, daniel }
  async function as(uid: string) {
    await db.exec('set role authenticated')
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
  function listing(uid: string, category: string, wants: string[]) {
    return {
      name: category,
      category,
      wants,
      condition: 'Excellent',
      description: '',
      photo: uid + '/items/' + crypto.randomUUID() + '.jpg',
    }
  }
  async function view() {
    return (await db.query<{ s: DemoState }>('select public.giftloop_snapshot() s')).rows[0].s
  }
  async function allowed(path: string, writing = false) {
    return (
      await db.query<{ ok: boolean }>('select public.giftloop_file_allowed($1,$2) ok', [path, writing])
    ).rows[0].ok
  }
  async function revision() {
    return (await db.query<{ rev: string }>('select revision rev from public.giftloop_catalog')).rows[0]
      .rev
  }
  for (const uid of [member, other, ...Object.values(demos)])
    await db.query('insert into auth.users values ($1)', [uid])
  await as(member)
  await act('init', { name: 'Emma Tan' })
  const realPhoto = listing(member, 'Water bottle', ['Headphones'])
  const realItem = await act('save', { ...realPhoto, condition: 'Good' })
  await as(other)
  await act('init')
  await act('save', { ...listing(other, 'Headphones', ['Water bottle']), condition: 'Good' })
  const realPair = (await view()).matches[0].id
  await act('message', { id: realPair, text: 'Personal message' })
  await db.exec('reset role')
  await db.exec(readFileSync('supabase/migrations/003_demo_isolation.sql', 'utf8'))
  await as(member)
  assert.equal((await view()).demoReady, false)
  const initialRevision = await revision()

  await t.test(
    'provisioned IDs enable the selector, protect identity and preserve the original conversation',
    async () => {
      await db.exec('reset role')
      for (const [username, id] of Object.entries(demos)) {
        await db.query('insert into giftloop.demo_accounts values($1,$2)', [id, username])
        await db.query("insert into giftloop.people(id,name,location) values($1,$2,'Singapore')", [
          id,
          username,
        ])
      }
      await as(emma)
      assert.equal((await view()).demoReady, false)
      await db.exec('reset role; update giftloop.demo_settings set ready=true')
      await as(member)
      const state = await view()
      assert.equal(state.demoReady, true)
      assert.equal(state.demoUsername, null)
      assert.equal(state.messages[0].text, 'Personal message')
      await assert.rejects(db.query('select * from giftloop.demo_accounts'))
      await assert.rejects(db.query("select giftloop.act_as($1, 'init', '{}')", [emma]))
      await assert.rejects(db.query('update giftloop.demo_settings set ready=false'))
      await as(emma)
      await act('init', { name: 'Spoof' })
      assert.equal((await view()).demoUsername, 'emma')
      assert.equal((await view()).profiles[0].name, 'emma')
      assert.equal((await view()).listings.length, 0)
      for (const field of ['name', 'photo', 'location']) {
        await assert.rejects(act('profile', { [field]: '' }), /managed by the presenter/)
      }
      await act('profile', { notifyMessages: false })
      assert.equal((await view()).profiles[0].notifyMessages, false)
    },
  )

  const bottle = listing(emma, 'Water bottle', ['Headphones', 'Backpack', 'Power bank'])
  const headphones = listing(alex, 'Headphones', ['Water bottle', 'Coffee mug', 'Umbrella'])
  const backpack = listing(priya, 'Backpack', ['Power bank', 'Wireless mouse', 'Notebook'])
  const powerBank = listing(daniel, 'Power bank', ['Backpack', 'Travel bag', 'Headphones'])
  const bottleId = await act('save', { ...bottle, condition: 'Like New' })
  await as(alex)
  await act('save', headphones)
  const first = (await view()).matches[0].id
  await act('message', { id: first, text: 'Meet at the library?' })
  await as(priya)
  await act('save', { ...backpack, condition: 'Like new' })
  await db.exec('reset role')
  await db.query("select giftloop.act_as($1,'save',$2::jsonb)", [daniel, JSON.stringify(powerBank)])
  await as(daniel)
  const second = (await view()).matches[0].id
  assert.notEqual(first, second)
  await t.test('manual and privileged saves match only the two reciprocal demo pairs', async () => {
    for (const [id, pair] of [
      [emma, first],
      [alex, first],
      [priya, second],
      [daniel, second],
    ]) {
      await as(id)
      const state = await view()
      assert.equal(state.listings.length, 4)
      assert.equal(state.profiles.length, 4)
      assert.equal(state.matches.length, 1)
      assert.equal(state.matches[0].id, pair)
      assert.equal(state.matches[0].status, 'pending')
      assert.deepEqual(state.matches[0].accepted, [])
      assert.equal(state.messages.length, pair === first ? 1 : 0)
    }
    const state = await view()
    for (const [offer, alias] of [
      [bottle, 'bottle'],
      [headphones, 'wireless headphones'],
      [backpack, 'bag'],
      [powerBank, 'portable charger'],
    ] as const) {
      const saved = state.listings.find((i) => i.category === offer.category)!
      assert.deepEqual(saved.haveTags, [offer.category.toLowerCase(), alias])
      assert.deepEqual(
        saved.wantTags,
        offer.wants.map((w) => w.toLowerCase()),
      )
    }
  })
  await t.test(
    'guessed IDs in both directions cannot cross catalog, chat or storage boundaries',
    async () => {
      for (const [uid, own, foreign, pair, photo] of [
        [member, realItem, bottleId, first, bottle.photo],
        [emma, bottleId, realItem, realPair, realPhoto.photo],
      ]) {
        await as(uid)
        await assert.rejects(act('request', { id: own, targetId: foreign }))
        await assert.rejects(act('save', { ...listing(uid, 'Mug', []), wantedItemIds: [foreign] }))
        await assert.rejects(act('message', { id: pair, text: 'No' }))
        await assert.rejects(act('accept', { id: pair }))
        await assert.rejects(act('rate', { id: pair, stars: 1 }))
        await assert.rejects(act('delete', { id: foreign }))
        assert.equal(await allowed(photo), false)
        assert.equal(await allowed(photo.replace('/items/', '/profiles/')), false)
        assert.equal(await allowed(photo, true), false)
      }
      await as(emma)
      assert.equal(await allowed(headphones.photo), true)
      assert.equal(await allowed(headphones.photo, true), false)
      assert.equal(await allowed(bottle.photo, true), true)
      assert.equal(await allowed(bottle.photo.replace('/items/', '/profiles/'), true), false)
      assert.equal(await allowed(alex + '/chats/' + first + '/file.jpg'), true)
      assert.equal(await allowed(daniel + '/chats/' + second + '/file.jpg'), false)
      await as(member)
      assert.equal(await revision(), initialRevision)
      assert.equal((await view()).listings.length, 2)
      assert.equal((await view()).matches.length, 1)
      assert.equal((await view()).messages.length, 1)
      assert.equal(await allowed(realPhoto.photo, true), true)
      await as(other)
      assert.equal(await allowed(realPhoto.photo), true)
    },
  )
  await t.test('the two approvals for each swap remain independent', async () => {
    await as(emma)
    await act('accept', { id: first })
    await as(alex)
    await act('accept', { id: first })
    assert.equal((await view()).matches[0].status, 'confirmed')
    await as(priya)
    assert.equal((await view()).matches[0].status, 'pending')
    await act('accept', { id: second })
    await as(daniel)
    await act('accept', { id: second })
    assert.equal((await view()).matches[0].status, 'confirmed')
    await as(member)
    assert.equal((await view()).matches[0].status, 'pending')
  })
})
