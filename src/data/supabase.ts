import { createClient } from '@supabase/supabase-js'
import { signInWithGoogle } from './googleAuth'
import { sessionOptions } from './session'
import { demo } from './demo'
import type { Repository, Snapshot } from './types'

const native = '__TAURI_INTERNALS__' in window
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
function configure(): Repository {
  if (!url && !key) return demo
  if (!url || !key || key.startsWith('sb_secret_'))
    throw new Error('Provide both the Supabase URL and a public publishable key.')
  const client = createClient(url, key, {
    auth: {
      ...sessionOptions(url, window.isSecureContext, native),
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  })
  const bucket = client.storage.from('giftloop')
  const urls = new Map<string, { signed: string; expires: number }>()
  const original = new Map<string, string>()
  const raw = (photo: string) => original.get(photo) ?? photo
  async function pictures(state: Snapshot) {
    const rows = [...state.listings, ...state.messages, ...state.profiles].filter((row) => row.photo)
    const paths = [
      ...new Set(rows.map((r) => r.photo).filter((p) => (urls.get(p)?.expires ?? 0) < Date.now())),
    ]
    if (paths.length) {
      const { data, error } = await bucket.createSignedUrls(paths, 3600)
      if (error) throw error
      for (const item of data) {
        if (item.path && item.signedUrl) {
          urls.set(item.path, { signed: item.signedUrl, expires: Date.now() + 3300000 })
          original.set(item.signedUrl, item.path)
        }
      }
    }
    for (const row of rows) row.photo = urls.get(row.photo)?.signed ?? ''
  }
  async function act(op: string, args: object = {}): Promise<string> {
    const { data, error } = await client.rpc('giftloop_act', { op, args })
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
  let reconnect = () => {}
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
    subscribe(next, fail) {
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
                const { data, error } = await client.rpc('giftloop_snapshot')
                if (error || !data) throw new Error(error?.message ?? 'No Supabase profile found.')
                if (!active || data.uid !== user.id) return
                await pictures(data)
                if (!stopped && request === version)
                  next({ ...data, guest: user.is_anonymous, email: user.email })
              } catch (e) {
                if (request === version) report(e)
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
      reconnect = () => {
        dispose()
        ready = undefined
        urls.clear()
        original.clear()
        connect()
      }
      connect()
      return () => {
        stopped = true
        dispose()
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
    saveListing(input, id) {
      return change('save', { ...input, id, photo: raw(input.photo) })
    },
    request: (id, targetId) => change('request', { id, targetId }),
    deleteListing: (id) => decide('delete', id),
    accept: (id) => decide('accept', id),
    decline: (id) => decide('decline', id),
    complete: (id) => decide('complete', id),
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
