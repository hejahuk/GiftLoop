import { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { demoProfiles } from '../src/data/presenters'
import type { Snapshot } from '../src/data/types'

test('shared Auth accounts and presenter reset stay isolated from real members', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create role supabase_auth_admin;
    create schema auth;
    create table auth.users(
      id uuid primary key, email text, email_change text, phone text, phone_change text,
      email_confirmed_at timestamptz, encrypted_password text, raw_user_meta_data jsonb,
      raw_app_meta_data jsonb, last_sign_in_at timestamptz, updated_at timestamptz,
      role text, deleted_at timestamptz, confirmed_at timestamptz generated always as (email_confirmed_at) stored
    );
    create table auth.identities(
      id uuid primary key default gen_random_uuid(), user_id uuid, provider text,
      identity_data jsonb, last_sign_in_at timestamptz, updated_at timestamptz,
      email text generated always as (identity_data->>'email') stored
    );
    create table auth.mfa_factors(id uuid primary key default gen_random_uuid(), user_id uuid);
    grant usage on schema auth to supabase_auth_admin;
    grant all on all tables in schema auth to supabase_auth_admin;
    create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text);
    create publication supabase_realtime;
  `)
  for (const version of ['001_giftloop', '002_explore', '003_demo_isolation', '004_demo_guard']) {
    await db.exec(readFileSync('supabase/migrations/' + version + '.sql', 'utf8'))
  }
  const ids = Array.from({ length: 6 }, () => crypto.randomUUID())
  const [emma, alex, priya, daniel, a, b] = ids
  const avatar = (id: string) => id + '/profiles/1234.jpg'
  const data = demoProfiles.map((p, i) => ({
    category: p.category,
    name: p.title,
    description: p.description,
    wants: p.wants,
    condition: p.condition,
    photo: ids[i] + '/items/1234.jpg',
  }))
  for (const [i, id] of ids.entries()) {
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at,encrypted_password) values ($1,$2,now(),'hash')",
      [id, id + '@giftloop.example'],
    )
    await db.query(
      "insert into auth.identities(user_id,provider,identity_data) values ($1,'email',jsonb_build_object('email',$2::text))",
      [id, id + '@giftloop.example'],
    )
    await db.query('insert into giftloop.people(id,name,photo) values($1,$2,$3)', [id, id, avatar(id)])
    if (i < 4)
      await db.query(
        'insert into giftloop.demo_accounts(id,username,template) values($1,$2,$3::jsonb)',
        [id, demoProfiles[i].username, JSON.stringify(data[i])],
      )
  }
  async function as(id: string) {
    await db.exec('set role authenticated')
    await db.query("select set_config('test.uid',$1,false)", [id])
  }
  async function view(id: string) {
    await as(id)
    return (await db.query<{ s: Snapshot }>('select public.giftloop_snapshot() s')).rows[0].s
  }
  async function act(id: string, op: string, arg: object = {}) {
    await as(id)
    return (
      await db.query<{ id: string }>('select public.giftloop_act($1,$2::jsonb) id', [
        op,
        JSON.stringify(arg),
      ])
    ).rows[0].id
  }
  async function reset(mode: string) {
    await db.exec('reset role')
    await db.query('select giftloop.reset_demo($1)', [mode])
  }
  async function canUpload(path: string) {
    return (await db.query<{ ok: boolean }>('select public.giftloop_file_allowed($1,true) ok', [path]))
      .rows[0].ok
  }

  await t.test(
    'password sign-in can update housekeeping, but no credentials or identity can change',
    async () => {
      await db.exec('set role supabase_auth_admin')
      await db.query('update auth.users set last_sign_in_at=now(),updated_at=now() where id=$1', [emma])
      await db.query(
        'update auth.identities set last_sign_in_at=now(),updated_at=now() where user_id=$1',
        [emma],
      )
      for (const update of [
        "email='other@example.com'",
        "encrypted_password='replacement'",
        "email_change='other@example.com'",
        "phone='123'",
        "phone_change='456'",
        "raw_user_meta_data='{}'",
        "raw_app_meta_data='{}'",
        'deleted_at=now()',
        "role='admin'",
      ]) {
        await assert.rejects(
          db.query('update auth.users set ' + update + ' where id=$1', [emma]),
          /managed by GiftLoop/,
        )
      }
      await assert.rejects(
        db.query('delete from auth.users where id=$1', [alex]),
        /managed by GiftLoop/,
      )
      await assert.rejects(
        db.query("insert into auth.identities(user_id,provider) values($1,'google')", [priya]),
        /fixed/,
      )
      await assert.rejects(db.query('delete from auth.identities where user_id=$1', [daniel]), /fixed/)
      await assert.rejects(
        db.query('update auth.identities set user_id=$1 where user_id=$2', [emma, a]),
        /fixed/,
      )
      await assert.rejects(
        db.query('update auth.identities set user_id=$1 where user_id=$2', [b, alex]),
        /fixed/,
      )
      await assert.rejects(
        db.query("update auth.identities set identity_data='{}' where user_id=$1", [emma]),
        /fixed/,
      )
      await assert.rejects(
        db.query('insert into auth.mfa_factors(user_id) values($1)', [emma]),
        /fixed/,
      )
      await db.query(
        "update auth.users set email='member@example.org',encrypted_password='replacement' where id=$1",
        [a],
      )
      await db.query("insert into auth.identities(user_id,provider) values($1,'google')", [a])
      await db.query('insert into auth.mfa_factors(user_id) values($1)', [a])
      await assert.rejects(
        db.query('update auth.mfa_factors set user_id=$1 where user_id=$2', [emma, a]),
        /fixed/,
      )
    },
  )
  await t.test(
    'only the exact initial avatar can be uploaded and reset requires a privileged wrapper',
    async () => {
      await as(emma)
      assert.equal(await canUpload(avatar(emma)), true)
      assert.equal(await canUpload(avatar(alex)), false)
      assert.equal(await canUpload(emma + '/profiles/0000.jpg'), false)
      await db.exec('reset role; update giftloop.demo_settings set ready=true')
      await as(emma)
      assert.equal(await canUpload(avatar(emma)), false)
      await as(a)
      assert.equal(await canUpload(a + '/profiles/0000.jpg'), true)
      for (const role of ['authenticated', 'anon', 'service_role']) {
        await db.exec('set role ' + role)
        await assert.rejects(db.query("select giftloop.reset_demo('fresh')"), /permission denied/)
      }
      await assert.rejects(reset('unknown'), /Invalid demo mode/)
    },
  )
  await t.test(
    'fresh removes all demo activity, Ready generates two real pending pairs, and reset is repeatable',
    async () => {
      for (const [uid, i] of [
        [a, 0],
        [b, 1],
      ] as const)
        await act(uid, 'save', { ...data[i], photo: uid + '/items/111.jpg' })
      const live = (await view(a)).matches[0].id
      await act(a, 'message', { id: live, text: 'Private' })
      await act(a, 'accept', { id: live })
      const genuine = await view(a)
      await reset('ready')
      const first = (await view(alex)).matches[0].id
      await act(emma, 'message', { id: first, text: 'Hello' })
      await act(alex, 'accept', { id: first })
      await act(emma, 'accept', { id: first })
      await act(alex, 'complete', { id: first })
      await act(emma, 'rate', { id: first, stars: 5 })
      await act(emma, 'read', { key: 'alerts' })
      await act(emma, 'profile', { notifyMatches: false })
      const temp = await act(emma, 'save', data[0])
      await act(emma, 'delete', { id: temp })
      await reset('fresh')
      assert.deepEqual(
        (await db.query('select "ownerId" from giftloop.items where "ownerId"=$1', [emma])).rows,
        [],
      )
      for (const id of ids.slice(0, 4)) {
        const state = await view(id)
        for (const rows of [state.matches, state.listings, state.messages, state.ratings])
          assert.deepEqual(rows, [])
        assert.deepEqual(state.seen, {})
        assert.equal(state.profiles[0].notifyMatches, true)
        assert.equal((await db.query('select * from public.giftloop_updates')).rows.length, 1)
      }
      await reset('ready')
      await reset('ready')
      for (const [id, partner] of [
        [emma, alex],
        [priya, daniel],
      ]) {
        const state = await view(id)
        assert.equal(state.matches.length, 1)
        assert.equal(state.matches[0].status, 'pending')
        assert.deepEqual(state.matches[0].accepted, [])
        assert.ok(state.matches[0].userIds.includes(partner))
        assert.equal(state.listings.length, 4)
      }
      assert.deepEqual(await view(a), genuine)
    },
  )
  await t.test('broken templates and mixed ownership abort and preserve the prior state', async () => {
    const demo = await view(emma)
    const genuine = await view(a)
    await db.exec(
      "reset role; update giftloop.demo_accounts set template=jsonb_set(template,'{wants}','[\"Toy\"]') where username='emma'",
    )
    await assert.rejects(reset('ready'), /expected matches/)
    assert.deepEqual(await view(emma), demo)
    await db.exec('reset role')
    await db.query(
      'insert into giftloop.pairs("itemIds","userIds","createdAt","updatedAt") values(array[$1,$2]::uuid[],array[$3,$4]::uuid[],0,0)',
      [demo.listings[0].id, genuine.listings[0].id, emma, a],
    )
    await assert.rejects(reset('fresh'), /Mixed demo/)
    assert.deepEqual(await view(emma), demo)
    assert.deepEqual(await view(a), genuine)
  })
})
