import { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { demoProfiles } from '../src/data/presenters'
import type { Snapshot } from '../src/data/types'

test('demo session and presenter endpoints', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  // Stand-ins for hosted Supabase services only. All RPC logic is run unchanged.
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
    create table auth.identities(user_id uuid);
    create table auth.mfa_factors(user_id uuid);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql as $$ select current_setting('test.jwt')::jsonb $$;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text);
    create publication supabase_realtime;
    create schema vault;
    create table vault.decrypted_secrets(id uuid primary key, decrypted_secret text);
    create schema extensions;
    create type extensions.http_header as (field text, value text);
    create function extensions.http_header(text,text) returns extensions.http_header language sql as $$ select $1,$2 $$;
    create type extensions.http_request as (method text,uri text,headers extensions.http_header[],content_type text,content text);
    create type extensions.http_response as (status int,content text);
    create function extensions.http(r extensions.http_request) returns extensions.http_response language sql as $$
      select 200, jsonb_build_object('user',jsonb_build_object('id',u.id),
        'access_token','mock-access','refresh_token','mock-refresh','internal','redacted')::text
      from auth.users u where u.email=r.content::jsonb->>'email'
        and r.content::jsonb->>'password'='test-only-'||u.id
        and r.method='POST' and r.uri='https://abcdefghijklmnopqrst.supabase.co/auth/v1/token?grant_type=password'
        and (r.headers[1]).field='apikey' and r.content_type='application/json'
    $$;
  `)
  for (const file of [
    '001_giftloop',
    '002_explore',
    '003_demo_isolation',
    '004_demo_guard',
    '005_demo_endpoints',
  ]) {
    const sql = readFileSync('supabase/migrations/' + file + '.sql', 'utf8')
    await db.exec(
      sql.replace(/^create extension if not exists (http|supabase_vault) with schema \w+;$/gm, ''),
    )
  }

  const code: string = crypto.randomUUID()
  const key = 'sb_publishable_' + crypto.randomUUID()
  const ids = new Map<string, string>()
  await db.query(
    "update giftloop.demo_settings set project_origin='https://abcdefghijklmnopqrst.supabase.co',presenter_digest=encode(sha256(convert_to($1,'UTF8')),'hex')",
    [code],
  )
  for (const p of demoProfiles) {
    const id = crypto.randomUUID()
    ids.set(p.username, id)
    const item = { ...p, name: p.title, photo: id + '/items/1234.jpg' }
    await db.query('insert into auth.users values($1,$2,now())', [id, p.username + '@giftloop.example'])
    await db.query('insert into giftloop.people(id,name,photo) values($1,$2,$3)', [
      id,
      p.name,
      id + '/profiles/1234.jpg',
    ])
    await db.query('insert into vault.decrypted_secrets values($1,$2)', [id, 'test-only-' + id])
    await db.query(
      'insert into giftloop.demo_accounts(id,username,template,password_id) values($1,$2,$3,$1)',
      [id, p.username, JSON.stringify(item)],
    )
  }
  async function as(id = '', guest = false) {
    await db.exec('set role authenticated')
    await db.query("select set_config('test.uid',$1,false),set_config('test.jwt',$2,false)", [
      id,
      JSON.stringify({ is_anonymous: guest }),
    ])
  }
  async function rpc<T = Record<string, unknown>>(call: string, args: unknown[] = []) {
    return (await db.query<{ result: T }>('select public.giftloop_' + call + ' result', args)).rows[0]
      .result
  }
  const login = (user: string, presenter?: string) =>
    rpc('demo_login($1,$2,$3)', [user, key, presenter ?? null])
  const reset = (mode: string, presenter = code, confirmed = true) =>
    rpc('demo_reset($1,$2,$3)', [mode, presenter, confirmed])
  const view = () => rpc<Snapshot>('snapshot()')

  await t.test(
    'only the presenter can authenticate a designated demo profile before activation',
    async () => {
      await db.exec('set role anon')
      await assert.rejects(login('emma', code), /permission denied/)
      await assert.rejects(reset('activate'), /permission denied/)
      await as()
      assert.equal((await reset('activate')).error, 'forbidden')
      await as(crypto.randomUUID())
      assert.equal((await login('emma', code)).error, 'forbidden')
      await as(crypto.randomUUID(), true)
      assert.equal((await login('emma')).error, 'unavailable')
      assert.equal((await login('emma', 'invalid')).error, 'unavailable')
      assert.equal((await login('unknown', code)).error, 'invalid_profile')
      assert.equal((await login('emma', code)).uid, ids.get('emma'))
      assert.equal((await reset('activate')).error, 'forbidden')
    },
  )
  await t.test('activation requires complete photos and is safe to repeat after progress', async () => {
    await as(ids.get('emma'))
    assert.equal((await reset('activate', 'wrong')).error, 'invalid_code')
    assert.equal((await reset('activate', code, false)).error, 'forbidden')
    assert.equal((await reset('activate')).error, 'missing_assets')
    await db.exec(`reset role;
      insert into storage.objects select 'giftloop',photo from giftloop.people;
      insert into storage.objects select 'giftloop',template->>'photo' from giftloop.demo_accounts;`)
    await as(ids.get('emma'))
    assert.deepEqual(await reset('activate'), { ok: true })
    const match = (await view()).matches[0]
    await rpc("act('accept',$1)", [JSON.stringify({ id: match.id })])
    assert.equal((await reset('activate')).already_ready, true)
    assert.deepEqual((await view()).matches[0].accepted, [ids.get('emma')])
    assert.equal((await reset('fresh')).ok, true)
    assert.equal((await view()).listings.length, 0)
    assert.equal((await reset('ready')).ok, true)
    assert.equal((await view()).listings.length, 4)
    assert.deepEqual((await view()).matches[0].accepted, [])
  })
  await t.test(
    'only four identities are served, responses are minimal and logins are rate limited',
    async () => {
      await as(crypto.randomUUID(), true)
      for (const [username, uid] of ids) {
        assert.deepEqual(await login(username), {
          uid,
          access_token: 'mock-access',
          refresh_token: 'mock-refresh',
        })
      }
      assert.equal((await login('emma@giftloop.example')).error, 'invalid_profile')
      await as(ids.get('alex'))
      for (let i = 0; i < 16; i++) assert.equal((await login('priya')).uid, ids.get('priya'))
      assert.equal((await login('priya')).error, 'limited')
    },
  )
})
