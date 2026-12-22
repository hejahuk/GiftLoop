import { markDemoCopies, type preview } from './demoPhotos'
import { plazaClient } from '../plaza/client'
import { emailFlow } from './email'
import { createClient } from '@supabase/supabase-js'
import { signInWithGoogle } from './googleAuth'
import { sessionOptions } from './session'
import { demo } from './demo'
import { demoProfiles } from './presenters'
import type { Repository, Snapshot } from './types'

const native = '__TAURI_INTERNALS__' in window
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
function configure(): Repository {
  if (!url && !key) return demo
  if (!url || !key || key.startsWith('sb_secret_'))
    throw new Error('Provide both the Supabase URL and a public publishable key.')
  const { rememberRoom, ...options } = sessionOptions(url, window.isSecureContext, native)
  const client = createClient(url, key, {
    auth: {
      ...options,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  })
  const bucket = client.storage.from('giftloop')
  const urls = new Map<string, { signed: string; expires: number }>()
  const original = new Map<string, string>()
  const raw = (photo: string) => original.get(photo) ?? photo
  const demoPreviews = new Map<string, ReturnType<typeof preview>>()
  let generation = 0
  function clearPhotos() {
    ++generation
    urls.clear()
    original.clear()
    demoPreviews.clear()
  }
  async function pictures(state: Snapshot) {
    const current = generation
    const rows = [...state.listings, ...state.messages, ...state.profiles].filter((row) => row.photo)
    for (const item of state.listings)
      if (item.mystery && !item.photo) {
        item.sealed = true
        item.photo = '/gift-mascot.webp'
      }
    const angles = state.listings.flatMap((item) => item.angles ?? [])
    const paths = [
      ...new Set(
        rows
          .map((r) => r.photo)
          .concat(angles)
          .filter((p) => (urls.get(p)?.expires ?? 0) < Date.now()),
      ),
    ]
    if (paths.length) {
      const { data, error } = await bucket.createSignedUrls(paths, 3600)
      if (error) throw error
      if (current !== generation) return
      for (const item of data) {
        if (item.path && item.signedUrl) {
          urls.set(item.path, { signed: item.signedUrl, expires: Date.now() + 3300000 })
          original.set(item.signedUrl, item.path)
        }
      }
    }
    for (const item of state.listings)
      item.angles = item.angles?.map((path) => urls.get(path)?.signed ?? '').filter(Boolean)
    for (const row of rows) row.photo = urls.get(row.photo)?.signed ?? ''
    if (state.demoUsername) await markDemoCopies(state.listings, demoPreviews)
  }
  async function act(op: string, args: object = {}): Promise<string> {
    const { data, error } = await client.rpc('giftloop_act', { op, args })
    if (error?.code === 'GL409') await reload()
    if (error) throw new Error(error.message)
    return data
  }
  async function start() {
    const result = await client.auth.getSession()
    if (result.error) throw result.error
    let user = result.data.session?.user
    if (!user) {
      const { data, error } = await client.auth.signInAnonymously()
      if (
        error?.code === 'anonymous_provider_disabled' ||
        /anonymous sign-ins are disabled/i.test(error?.message ?? '')
      ) {
        throw new Error(
          'Guest access is disabled. Ask the project owner to enable anonymous sign-ins in Supabase Auth, then try again.',
        )
      }
      if (error) throw error
      user = data.user!
    }
    await act('init', {
      name:
        user.user_metadata.full_name ||
        user.user_metadata.name ||
        (user.is_anonymous ? 'GiftLoop guest' : 'GiftLoop member'),
    })
    return user
  }
  let ready: ReturnType<typeof start> | undefined
  let disconnect = () => {}
  let reconnect = () => {}
  let switching = false
  let transitionView: () => void = () => {}
  let reload = async () => {}
  async function change(op: string, args: object) {
    const result = await act(op, args)
    await reload()
    return result
  }
  async function decide(op: string, id: string) {
    await change(op, { id })
  }
  return {
    plaza: plazaClient(client, rememberRoom),
    subscribe(next, fail, transition) {
      transitionView = transition ?? (() => {})
      let stopped = false
      let dispose = () => {}
      const report = (e: unknown) => {
        if (!stopped) fail(e instanceof Error ? e : new Error(String(e)))
      }
      function connect() {
        void (ready ??= start())
          .then((user) => {
            if (stopped) return
            let active = true
            let version = 0
            async function load() {
              if (!active) return
              const request = ++version
              try {
                const { data, error } = await client.rpc('giftloop_snapshot_v2')
                if (error || !data) throw new Error(error?.message ?? 'No Supabase profile found.')
                if (!active || data.uid !== user.id) return
                if (user.is_anonymous && data.demoReady) {
                  const cards = await client.rpc('giftloop_demo_cards')
                  if (!cards.error) data.demoCards = cards.data
                }
                await pictures(data)
                if (!stopped && request === version)
                  next({
                    ...data,
                    guest: user.is_anonymous,
                    email: user.email,
                    provider: user.app_metadata?.provider,
                  })
              } catch (e) {
                if (active && request === version) report(e)
              }
            }
            reload = load
            const channel = client
              .channel('giftloop-' + user.id)
              .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'giftloop_updates', filter: 'id=eq.' + user.id },
                load,
              )
              .on('postgres_changes', { event: '*', schema: 'public', table: 'giftloop_catalog' }, load)
              .subscribe((status) => {
                if (status === 'SUBSCRIBED') void load()
              })
            const timer = setInterval(load, 30000)
            window.addEventListener('online', load)
            dispose = () => {
              active = false
              ++version
              clearInterval(timer)
              window.removeEventListener('online', load)
              void client.removeChannel(channel)
            }
            void load()
          })
          .catch(report)
      }
      disconnect = () => {
        dispose()
        ready = undefined
        reload = async () => {}
        clearPhotos()
      }
      reconnect = () => {
        disconnect()
        connect()
      }
      connect()
      return () => {
        stopped = true
        dispose()
      }
    },
    async signInDemo(username) {
      if (switching || !demoProfiles.some((p) => p.username === username))
        throw new Error('Choose one of the four demo profiles.')
      switching = true
      try {
        // Obtain a grant before discarding the current session. Rate limiting
        // or a connection error leaves the current account usable.
        const { data, error } = await client.rpc('giftloop_demo_login', {
          chosen: username,
          project_key: key,
        })
        if (data?.error === 'limited') throw new Error('Too many switches. Try again in a minute.')
        if (error || !data?.access_token || !data?.refresh_token || !data.uid)
          throw new Error('Demo sign-in is unavailable. Please try again shortly.')
        disconnect()
        try {
          const result = await client.auth.signOut({ scope: 'local' })
          if (result.error) throw result.error
          transitionView()
          const session = await client.auth.setSession({
            access_token: data.access_token,
            refresh_token: data.refresh_token,
          })
          const user = session.data.user
          if (
            session.error ||
            user?.id !== data.uid ||
            user?.email !== username + '@giftloop.example'
          ) {
            await client.auth.signOut({ scope: 'local' })
            throw new Error('Couldn’t verify the selected demo account.')
          }
          history.replaceState(null, '', location.pathname + location.search + '#items')
        } finally {
          reconnect()
        }
      } finally {
        switching = false
      }
    },
    async resetDemo(mode, presenterCode) {
      const { data, error } = await client.rpc('giftloop_demo_reset', {
        mode,
        presenter_code: presenterCode,
        confirmed: true,
      })
      if (data?.error === 'invalid_code') throw new Error('Incorrect presenter code.')
      if (data?.error === 'limited') throw new Error('Too many reset attempts. Try again in a minute.')
      if (error || data?.ok !== true) throw new Error('Couldn’t reset the demo. Please try again.')
      clearPhotos()
      await reload()
    },
    async personal(op, args) {
      const { error } = await client.rpc('giftloop_personal', { op, args })
      if (error) throw Error(error.message)
      await reload()
    },
    async emailAccess(step, email, password, token) {
      if (switching) throw Error('Account change in progress.')
      switching = true
      try {
        const next = await emailFlow(client.auth, step, email, password, token)
        if (next) return next
        transitionView()
        reconnect()
      } finally {
        switching = false
      }
    },
    async signIn(signal) {
      await signInWithGoogle(client, url, key, native, signal)
      reconnect()
    },
    async signOut() {
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) throw error
      location.replace(location.pathname)
    },
    async markRead(keys) {
      for (const key of keys) await act('read', { key })
    },
    async editProfile(changes) {
      await change('profile', {
        ...changes,
        photo: changes.photo === undefined ? undefined : raw(changes.photo),
      })
    },
    async saveInterest(id, saving) {
      const { error } = await client.rpc('giftloop_wishlist', { item_id: id, saving })
      if (error) throw new Error(error.message)
      await reload()
    },
    async saveListing(input, id) {
      const args = { ...input, id, photo: raw(input.photo), angles: input.angles?.map(raw) }
      const { data, error } = await client.rpc('giftloop_publish', { args })
      if (error) throw new Error(error.message)
      await reload()
      return data
    },
    counter: (id, offerId, revision, offerRevision) =>
      change('counter', { id, offerId, revision, offerRevision }),
    bundle: (selection, previous) =>
      change('bundle', {
        id: previous?.id,
        revision: previous?.revision ?? 1,
        itemIds: selection.map((i) => i.id),
        itemRevisions: selection.map((i) => i.revision ?? 1),
      }),
    proposeLoop: (itemIds, itemRevisions) => change('loop', { itemIds, itemRevisions }),
    request: (id, targetId) => change('request', { id, targetId }),
    async pause(listing, paused) {
      const { error } = await client.rpc('giftloop_availability', { listing, paused })
      if (error) throw Error(error.message)
      await reload()
    },
    deleteListing: (id) => decide('delete', id),
    async accept(id, revision) {
      await change('accept', { id, revision })
    },
    decline: (id) => decide('decline', id),
    async unwrap(id) {
      const { error } = await client.rpc('giftloop_unwrap', { match_id: id })
      if (error) throw Error(error.message)
      await reload()
    },
    async meet(match, op, args) {
      const { data, error } = await client.rpc('giftloop_meet', {
        op,
        args: { ...args, id: match.id, revision: match.revision ?? 1 },
      })
      if (error) throw Error(error.message)
      if (op !== 'code') await reload()
      return data
    },
    async complete(id, match) {
      if (!match) throw Error('Review the exchange first.')
      const { data, error } = await client.rpc('giftloop_meet', {
        op: 'receipt',
        args: { id, revision: match.revision ?? 1, items: match.itemIds },
      })
      if (error) throw Error(error.message)
      await reload()
      return data === 'completed'
    },
    async rate(id, stars) {
      await change('rate', { id, stars })
    },
    async sendMessage(id, text, photo = '') {
      await change('message', { id, text, photo })
    },
    async upload(file, kind, id) {
      const user = await ready
      if (!user) throw new Error('Please sign in.')
      const path =
        user.id + '/' + kind + '/' + (kind === 'chats' ? id + '/' : '') + crypto.randomUUID() + '.jpg'
      const { error } = await bucket.upload(path, file, {
        contentType: 'image/jpeg',
        cacheControl: '0',
      })
      if (error) throw error
      return path
    },
  }
}
function initialize(): Repository {
  try {
    return configure()
  } catch (e) {
    return {
      ...demo,
      subscribe(_next, fail) {
        fail(e as Error)
        return () => {}
      },
    }
  }
}
export const repository = initialize()
