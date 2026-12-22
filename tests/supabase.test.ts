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
  function list(uid: string, category: string, wants: string[], id?: string) {
    return act('save', {
      id,
      category,
      wants,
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
})
