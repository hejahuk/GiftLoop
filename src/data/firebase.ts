import { getApps, initializeApp } from 'firebase/app'
import {
  browserSessionPersistence,
  connectAuthEmulator,
  getAuth,
  inMemoryPersistence,
  setPersistence,
  signInAnonymously,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth'
import { connectFirestoreEmulator, doc, getFirestore, onSnapshot } from 'firebase/firestore'
import { plazaClient } from '../plaza/client'
import { isMediaRef, mediaIdFromRef } from './backend/constants'
import { isAppError } from './backend/errors'
import {
  act as backendAct,
  availability as backendAvailability,
  meet as backendMeet,
  personal as backendPersonal,
  publish as backendPublish,
  snapshot as backendSnapshot,
  unwrap as backendUnwrap,
  wishlist as backendWishlist,
} from './backend/marketplace'
import { ClientFirestoreStore, fetchMediaDataUrl, uploadMediaDoc } from './backend/store'
import { emailFlow } from './email'
import { signInWithGoogle } from './googleAuth'
import { sessionOptions } from './session'
import type { Repository, Snapshot } from './types'

const native = '__TAURI_INTERNALS__' in window

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || '',
}

const useEmulator = import.meta.env.VITE_FIREBASE_USE_EMULATOR === 'true'

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Could not read the photo. Please try again.'))
    reader.readAsDataURL(blob)
  })
}

async function compressJpeg(file: Blob): Promise<string> {
  if (!file.size || file.size > 8 * 1024 * 1024) {
    throw new Error('Choose a photo up to 8 MB.')
  }
  const sourceUrl = await readBlobAsDataUrl(file)
  if (typeof document === 'undefined' || sourceUrl.length <= 160_000) {
    if (sourceUrl.length > 420_000) throw new Error('Choose a smaller photo.')
    return sourceUrl
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not decode photo.'))
      el.src = sourceUrl
    })
    const maxDim = 800
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return sourceUrl.slice(0, 420_000)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    let result = canvas.toDataURL('image/jpeg', 0.72)
    if (result.length > 400_000) result = canvas.toDataURL('image/jpeg', 0.52)
    if (result.length > 400_000) result = canvas.toDataURL('image/jpeg', 0.35)
    if (result.length > 440_000) throw new Error('Choose a smaller photo.')
    return result
  } catch (err) {
    if (err instanceof Error && err.message === 'Choose a smaller photo.') throw err
    if (sourceUrl.length <= 440_000) return sourceUrl
    throw new Error('Choose a smaller photo.')
  }
}

function unconfiguredRepository(error: Error): Repository {
  const fail = async () => {
    throw error
  }
  return {
    subscribe(_next, onError) {
      onError(error)
      return () => {}
    },
    editProfile: fail,
    saveInterest: fail,
    saveListing: fail,
    counter: fail,
    bundle: fail,
    proposeLoop: fail,
    request: fail,
    deleteListing: fail,
    accept: fail,
    decline: fail,
    unwrap: fail,
    meet: fail,
    complete: fail,
    rate: fail,
    sendMessage: fail,
    upload: fail,
  }
}

function configure(): Repository {
  const required = [
    firebaseConfig.apiKey,
    firebaseConfig.authDomain,
    firebaseConfig.projectId,
    firebaseConfig.appId,
  ]
  const present = required.filter(Boolean).length
  if (present !== required.length) {
    throw new Error('Configure all public Firebase environment variables before starting GiftLoop.')
  }

  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig)
  const auth = getAuth(app)
  const db = getFirestore(app)

  if (useEmulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
  }

  const getUid = () => auth.currentUser?.uid ?? ''
  const store = new ClientFirestoreStore(db, getUid)
  const policy = sessionOptions(firebaseConfig.projectId, window.isSecureContext, native)

  const urls = new Map<string, string>()
  const original = new Map<string, string>()
  const raw = (photo: string) => original.get(photo) ?? photo
  let generation = 0

  function clearPhotos() {
    ++generation
    urls.clear()
    original.clear()
  }

  async function resolveUrls(paths: string[]): Promise<void> {
    const current = generation
    const missing = [...new Set(paths.filter((p) => isMediaRef(p) && !urls.has(p)))]
    if (!missing.length) return
    await Promise.all(
      missing.map(async (refPath) => {
        try {
          const dataUrl = await fetchMediaDataUrl(db, mediaIdFromRef(refPath))
          if (current !== generation || !dataUrl) return
          urls.set(refPath, dataUrl)
          original.set(dataUrl, refPath)
        } catch {
          /* ignore inaccessible or deleted media */
        }
      }),
    )
  }

  async function signSingleUrl(path: string): Promise<string> {
    if (!path || path.startsWith('/') || path.startsWith('data:')) return path
    if (!isMediaRef(path)) return ''
    await resolveUrls([path])
    return urls.get(path) ?? ''
  }

  async function pictures(state: Snapshot) {
    const rows = [...state.listings, ...state.messages, ...state.profiles].filter((row) => row.photo)
    for (const item of state.listings) {
      if (item.mystery && !item.photo) {
        ;(item as { sealed?: boolean }).sealed = true
        item.photo = '/gift-mascot.webp'
      }
    }
    const angles = state.listings.flatMap((item) => item.angles ?? [])
    await resolveUrls(rows.map((r) => r.photo).concat(angles))
    for (const item of state.listings) {
      item.angles = item.angles
        ?.map((path) => (isMediaRef(path) ? (urls.get(path) ?? '') : path))
        .filter(Boolean)
    }
    for (const row of rows) {
      if (isMediaRef(row.photo)) row.photo = urls.get(row.photo) ?? ''
    }
  }

  async function act(op: string, args: object = {}): Promise<string> {
    try {
      return await backendAct(store, getUid(), op, args as Record<string, unknown>)
    } catch (err) {
      if (isAppError(err) && err.code === 'GL409') await reload()
      throw err instanceof Error ? err : new Error(String(err))
    }
  }

  let persistenceReady = false
  async function ensurePersistence() {
    if (persistenceReady) return
    persistenceReady = true
    await setPersistence(auth, policy.persistInTab ? browserSessionPersistence : inMemoryPersistence)
  }

  async function start(): Promise<User> {
    await ensurePersistence()
    await auth.authStateReady()
    let user = auth.currentUser
    if (user?.isAnonymous && !policy.shouldResumeGuest()) {
      await firebaseSignOut(auth)
      user = null
    }
    if (!user) {
      try {
        const cred = await signInAnonymously(auth)
        user = cred.user
      } catch (err) {
        const code = (err as { code?: string })?.code ?? ''
        if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
          throw new Error(
            'Guest access is disabled. Enable Anonymous sign-in under Firebase Console → Authentication → Sign-in method, then try again.',
          )
        }
        throw err
      }
    }
    await backendAct(store, user.uid, 'init', {
      name: user.displayName || (user.isAnonymous ? 'GiftLoop guest' : 'GiftLoop member'),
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

  function providerName(user: User): string {
    const id = user.providerData[0]?.providerId
    if (id === 'password') return 'email'
    if (id === 'google.com') return 'google'
    return user.isAnonymous ? 'anonymous' : (id ?? 'firebase')
  }

  return {
    plaza: plazaClient(store, db, getUid, signSingleUrl, policy.rememberRoom),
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
                const data = (await backendSnapshot(store, user.uid)) as Snapshot
                if (!active || data.uid !== user.uid) return
                await pictures(data)
                if (!stopped && request === version) {
                  next({
                    ...data,
                    guest: user.isAnonymous,
                    email: user.email ?? undefined,
                    provider: providerName(user),
                  })
                }
              } catch (e) {
                if (active && request === version) report(e)
              }
            }
            reload = load
            const unsubUser = onSnapshot(
              doc(db, 'signals_users', user.uid),
              () => void load(),
              () => {},
            )
            const unsubCatalog = onSnapshot(
              doc(db, 'signals_catalog', 'public'),
              () => void load(),
              () => {},
            )
            const timer = setInterval(load, 30_000)
            window.addEventListener('online', load)
            dispose = () => {
              active = false
              ++version
              clearInterval(timer)
              window.removeEventListener('online', load)
              unsubUser()
              unsubCatalog()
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
    async personal(op, args) {
      await backendPersonal(store, getUid(), op, args)
      await reload()
    },
    async emailAccess(step, email, password) {
      if (switching) throw Error('Account change in progress.')
      switching = true
      try {
        const next = await emailFlow(auth, step, email, password)
        if (next) return next
        policy.clearRooms()
        transitionView()
        reconnect()
      } finally {
        switching = false
      }
    },
    async signIn(signal) {
      await ensurePersistence()
      await signInWithGoogle(auth, native, signal)
      policy.clearRooms()
      transitionView()
      reconnect()
    },
    async signOut() {
      policy.clearRooms()
      await firebaseSignOut(auth)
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
      await backendWishlist(store, getUid(), id, saving)
      await reload()
    },
    async saveListing(input, id) {
      const args = { ...input, id, photo: raw(input.photo), angles: input.angles?.map(raw) }
      const result = await backendPublish(store, getUid(), args)
      await reload()
      return result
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
      await backendAvailability(store, getUid(), listing, paused)
      await reload()
    },
    deleteListing: (id) => decide('delete', id),
    async accept(id, revision) {
      await change('accept', { id, revision })
    },
    decline: (id) => decide('decline', id),
    async unwrap(id) {
      await backendUnwrap(store, getUid(), id)
      await reload()
    },
    async meet(match, op, args) {
      const result = await backendMeet(store, getUid(), op, {
        ...args,
        id: match.id,
        revision: match.revision ?? 1,
      })
      if (op !== 'code') await reload()
      return result
    },
    async complete(id, match) {
      if (!match) throw Error('Review the exchange first.')
      const result = await backendMeet(store, getUid(), 'receipt', {
        id,
        revision: match.revision ?? 1,
        items: match.itemIds,
      })
      await reload()
      return result === 'completed'
    },
    async rate(id, stars) {
      await change('rate', { id, stars })
    },
    async sendMessage(id, text, photo = '') {
      await change('message', { id, text, photo: raw(photo) })
    },
    async upload(file, kind, id) {
      const user = await (ready ??= start())
      if (!user) throw new Error('Please sign in.')
      const dataUrl = await compressJpeg(file)
      const mediaRef = await uploadMediaDoc(db, user.uid, kind, dataUrl, id)
      urls.set(mediaRef, dataUrl)
      original.set(dataUrl, mediaRef)
      return mediaRef
    },
  }
}

function initialize(): Repository {
  try {
    return configure()
  } catch (e) {
    return unconfiguredRepository(e instanceof Error ? e : new Error(String(e)))
  }
}

export const repository = initialize()
