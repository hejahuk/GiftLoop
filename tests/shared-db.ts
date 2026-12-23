import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import type { TestContext } from 'node:test'
import type { Snapshot } from '../src/data/types'

export async function swapDatabase(t: TestContext, migration = 6) {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, is_anonymous boolean);
    create table auth.identities(user_id uuid);
    create table auth.mfa_factors(user_id uuid);
    create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
    create function auth.jwt() returns jsonb language sql as $$ select current_setting('test.jwt')::jsonb $$;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text);
    create publication supabase_realtime;
    create schema vault;
    create table vault.decrypted_secrets(id uuid primary key, decrypted_secret text);
    create schema extensions;
    create type extensions.http_response as (status int,content text);
  `)
  for (const file of [
    '001_giftloop',
    '002_explore',
    '003_demo_isolation',
    '004_demo_guard',
    '005_demo_endpoints',
    '006_loops',
    '007_counteroffers',
    '008_offer_revisions',
    '009_wishlist',
    '010_angles',
    '011_bundles',
    '012_mystery',
    '013_unwrap',
    '014_demo_duplicates',
    '015_demo_cards',
    '016_catalog_indexes',
    '017_preferences',
    '018_listing_terms',
    '019_rings',
    '020_handover',
    '021_plaza',
    '022_village',
    '023_town',
  ].slice(0, migration)) {
    const source = readFileSync('supabase/migrations/' + file + '.sql', 'utf8')
    await db.exec(source.replace(/^create extension .*;$/gm, ''))
  }

  const guests = new Set<string>()
  async function person(name: string, kind: 'guest' | 'google' | 'demo' = 'google') {
    const id = crypto.randomUUID()
    if (kind === 'guest') guests.add(id)
    await db.exec('reset role')
    await db.query('insert into auth.users(id, is_anonymous) values ($1,$2)', [id, guests.has(id)])
    await db.query('insert into giftloop.people(id,name) values ($1,$2)', [id, name])
    if (kind === 'demo')
      await db.query('insert into giftloop.demo_accounts(id,username) values ($1,$2)', [id, name])
    return id
  }

  async function as(user: string) {
    await db.exec('set role authenticated')
    await db.query("select set_config('test.uid',$1,false),set_config('test.jwt',$2,false)", [
      user,
      JSON.stringify({ is_anonymous: guests.has(user) }),
    ])
  }
  async function act(user: string, op: string, args: object) {
    await as(user)
    return (
      await db.query<{ id: string }>('select public.giftloop_act($1,$2::jsonb) id', [
        op,
        JSON.stringify(args),
      ])
    ).rows[0].id
  }
  const save = (user: string, category: string, wants: string[], id?: string) =>
    act(user, 'save', {
      id,
      category,
      name: category,
      wants,
      condition: 'Excellent',
      description: '',
      photo: user + '/items/' + crypto.randomUUID() + '.jpg',
    })
  async function view(user: string, legacy = false) {
    await as(user)
    const sql = legacy
      ? 'select public.giftloop_snapshot() s'
      : 'select public.giftloop_snapshot_v2() s'
    return (await db.query<{ s: Snapshot }>(sql)).rows[0].s
  }
  return { db, as, person, act, save, view }
}
