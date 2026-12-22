import type { FirebaseApp } from 'firebase/app'
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth'
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  increment,
  onSnapshot,
  onSnapshotsInSync,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentSnapshot,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore'
import { connectStorageEmulator, getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage'
import { canMatch, matchId } from './matching'
import type { Listing, Match, Message, Profile, Rating, Repository, Snapshot } from './types'

type Pair = Match & { versions: [Timestamp, Timestamp] }
type Preferences = Pick<Profile, 'notifyMatches' | 'notifyMessages'>
const defaults: Preferences = { notifyMatches: true, notifyMessages: true }

function data(snapshot: DocumentSnapshot) {
  const value = snapshot.data({ serverTimestamps: 'estimate' })
  if (!value) throw new Error('This item or match is no longer available.')
  return value
}

function record<T>(snapshot: DocumentSnapshot) {
  const { createdAt, updatedAt, ...fields } = data(snapshot)
  return {
    ...fields,
    id: snapshot.id,
    createdAt: createdAt.toMillis(),
    ...(updatedAt && { updatedAt: updatedAt.toMillis() }),
  } as T
}

function fresh(pair: Pair, a: DocumentData, b: DocumentData) {
  return pair.versions[0].isEqual(a.updatedAt) && pair.versions[1].isEqual(b.updatedAt)
}

export function createFirebaseRepo(app: FirebaseApp, emulators = false): Repository {
  const auth = getAuth(app)
  const db = getFirestore(app)
  const storage = getStorage(app)
  if (emulators) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8180)
    connectStorageEmulator(storage, '127.0.0.1', 9199)
  }

  const items = collection(db, 'listings')
  const pairs = collection(db, 'matches')
  const people = collection(db, 'profiles')

  function uid() {
    if (!auth.currentUser) throw new Error('Please sign in to continue.')
    return auth.currentUser.uid
  }

  async function ensureProfile(user: User) {
    const profile = doc(people, user.uid)
    await runTransaction(db, async (tx) => {
      if ((await tx.get(profile)).exists()) return
      tx.set(profile, {
        name: user.displayName?.trim().slice(0, 100) || 'GiftLoop member',
        photo:
          user.photoURL && /^https:\/\/lh[0-9]\.googleusercontent\.com\//.test(user.photoURL)
            ? user.photoURL
            : '',
        location: '',
      })
    })
  }

  // The two owners can discover the same pair concurrently. A canonical doc ID
  // and version check preserve prior decisions until an offer actually changes.
  async function discover(left: string, right: string) {
    const itemIds = [left, right].sort()
    const pair = doc(pairs, matchId(left, right))
    await runTransaction(db, async (tx) => {
      const [a, b, previous] = await Promise.all([
        tx.get(doc(items, itemIds[0])),
        tx.get(doc(items, itemIds[1])),
        tx.get(pair),
      ])
      if (!a.exists() || !b.exists() || !canMatch(record<Listing>(a), record<Listing>(b))) return
      if (previous.exists() && fresh(record<Pair>(previous), data(a), data(b))) return
      tx.set(pair, {
        itemIds,
        userIds: [data(a).ownerId, data(b).ownerId],
        versions: [data(a).updatedAt, data(b).updatedAt],
        status: 'pending',
        accepted: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    })
  }

  function listen(user: User, next: (value: Snapshot) => void, error: (e: Error) => void) {
    const id = user.uid
    const threads = new Map<string, Unsubscribe>()
    const messages = new Map<string, Message[]>()
    let listings: Listing[] | undefined
    let matches: Pair[] | undefined
    let profiles: Profile[] | undefined
    let ratings: Rating[] | undefined
    let preferences: Preferences | undefined
    let initial = true
    let closed = false

    function publish() {
      if (closed || !profiles || !listings || !matches || !preferences || !ratings) return
      const index = new Map(listings.map((item) => [item.id, item]))
      // A declined pair can be considered again after an edit. A stale pending
      // match disappears immediately when one item is removed or reserved elsewhere.
      const visible = matches.map(({ versions, ...m }): Match => {
        if (
          m.status === 'pending' &&
          m.itemIds.some((key, i) => {
            const item = index.get(key)
            return item?.status !== 'active' || item.updatedAt !== versions[i].toMillis()
          })
        )
          return { ...m, accepted: [], status: 'cancelled' }
        return m
      })
      next({
        uid: id,
        listings,
        matches: visible,
        ratings,
        profiles: profiles.map((p) => (p.id === id ? { ...p, ...preferences } : p)),
        messages: Array.from(messages.values())
          .flat()
          .sort((a, b) => a.createdAt - b.createdAt),
      })

      // Repair any interrupted post-save matching pass on the next sign-in.
      if (initial) {
        initial = false
        const known = new Map(matches.map((m) => [m.id, m]))
        for (const own of listings.filter((item) => item.ownerId === id && item.status === 'active')) {
          for (const candidate of listings) {
            if (!canMatch(own, candidate)) continue
            const pair = known.get(matchId(own.id, candidate.id))
            if (
              !pair ||
              pair.itemIds.some((key, i) => index.get(key)?.updatedAt !== pair.versions[i].toMillis())
            ) {
              void discover(own.id, candidate.id).catch((e) => {
                if (!closed) error(e)
              })
            }
          }
        }
      }
    }

    const options = { includeMetadataChanges: true }
    // One commit can change both the active listings and the matching pair.
    // Publish only once all listeners have seen it to avoid transient cancellations.
    const stop = [
      onSnapshotsInSync(db, publish),
      onSnapshot(
        people,
        options,
        (snap) => {
          if (snap.metadata.hasPendingWrites) return
          profiles = snap.docs.map((d) => ({ ...defaults, ...data(d), id: d.id }) as Profile)
        },
        error,
      ),
      onSnapshot(
        collection(people, id, 'ratings'),
        options,
        (snap) => {
          if (snap.metadata.hasPendingWrites) return
          ratings = snap.docs.map((d) => data(d) as Rating)
        },
        error,
      ),
      onSnapshot(
        doc(db, 'preferences', id),
        options,
        (snap) => {
          if (snap.metadata.hasPendingWrites) return
          preferences = { ...defaults, ...snap.data() }
        },
        error,
      ),
      onSnapshot(
        query(items, where('status', 'in', ['active', 'reserved', 'swapped'])),
        options,
        (snap) => {
          if (snap.metadata.hasPendingWrites) return
          listings = snap.docs.map((d) => record<Listing>(d)).sort((a, b) => b.createdAt - a.createdAt)
        },
        error,
      ),
      onSnapshot(
        query(pairs, where('userIds', 'array-contains', id)),
        options,
        (snap) => {
          if (snap.metadata.hasPendingWrites) return
          matches = snap.docs.map((d) => record<Pair>(d)).sort((a, b) => b.updatedAt - a.updatedAt)
          for (const match of matches) {
            if (threads.has(match.id)) continue
            const conversation = collection(pairs, match.id, 'messages')
            threads.set(
              match.id,
              onSnapshot(
                conversation,
                options,
                (thread) => {
                  if (thread.metadata.hasPendingWrites) return
                  messages.set(
                    match.id,
                    thread.docs.map((d) => ({ ...record<Message>(d), matchId: match.id })),
                  )
                },
                error,
              ),
            )
          }
        },
        error,
      ),
    ]

    return () => {
      closed = true
      for (const unsubscribe of [...stop, ...threads.values()]) unsubscribe()
    }
  }

  async function decide(id: string, action: 'accept' | 'decline' | 'complete') {
    const actor = uid()
    const pair = doc(pairs, id)
    await runTransaction(db, async (tx) => {
      const match = record<Pair>(await tx.get(pair))
      if (!match.userIds.includes(actor)) throw new Error('You are not part of this match.')
      const [a, b] = await Promise.all(match.itemIds.map((key) => tx.get(doc(items, key))))
      const update = { updatedAt: serverTimestamp() }
      if (action === 'complete') {
        if (
          match.status !== 'confirmed' ||
          [a, b].some((d) => data(d).status !== 'reserved' || data(d).swapId !== id)
        ) {
          throw new Error('Only a confirmed swap can be completed.')
        }
        for (const d of [a, b]) tx.update(d.ref, { ...update, status: 'swapped' })
        tx.update(pair, { ...update, status: 'completed' })
        return
      }

      if (
        match.status !== 'pending' ||
        !fresh(match, data(a), data(b)) ||
        !canMatch(record<Listing>(a), record<Listing>(b))
      ) {
        throw new Error('This match has changed or an item is no longer available.')
      }
      if (action === 'decline') {
        tx.update(pair, { ...update, status: 'declined' })
        return
      }
      if (match.accepted.includes(actor)) throw new Error('You already accepted this swap.')
      const accepted = [...match.accepted, actor]
      const confirmed = accepted.length === 2
      if (confirmed) {
        for (const d of [a, b]) tx.update(d.ref, { ...update, status: 'reserved', swapId: id })
      }
      tx.update(pair, { ...update, accepted, status: confirmed ? 'confirmed' : 'pending' })
    })
  }

  return {
    subscribe(next, error) {
      let cleanup: Unsubscribe | undefined
      let generation = 0
      const stop = onAuthStateChanged(
        auth,
        (user) => {
          const token = ++generation
          cleanup?.()
          if (!user) {
            next({ uid: '', profiles: [], listings: [], matches: [], messages: [], ratings: [] })
            return
          }
          void ensureProfile(user)
            .then(() => {
              if (generation === token) cleanup = listen(user, next, error)
            })
            .catch((e) => {
              if (generation === token) error(e)
            })
        },
        error,
      )
      return () => {
        generation++
        stop()
        cleanup?.()
      }
    },

    async signIn() {
      const result = await signInWithPopup(auth, new GoogleAuthProvider())
      await ensureProfile(result.user)
    },
    signOut: () => signOut(auth),

    async editProfile(changes) {
      const id = uid()
      const { notifyMatches, notifyMessages, ...fields } = changes
      const batch = writeBatch(db)
      if (Object.keys(fields).length) batch.update(doc(people, id), fields)
      if (notifyMatches !== undefined || notifyMessages !== undefined) {
        const prefs = doc(db, 'preferences', id)
        const current = { ...defaults, ...(await getDoc(prefs)).data() }
        batch.set(prefs, {
          notifyMatches: notifyMatches ?? current.notifyMatches,
          notifyMessages: notifyMessages ?? current.notifyMessages,
        })
      }
      await batch.commit()
    },

    async saveListing(input, id) {
      const target = id ? doc(items, id) : doc(items)
      const { name, photo, category, condition, description, wants } = input
      const fields = {
        name: name.trim(),
        photo,
        category,
        condition,
        description: description.trim(),
        wants,
        ownerId: uid(),
        status: 'active' as const,
        updatedAt: serverTimestamp(),
      }
      if (id) {
        await runTransaction(db, async (tx) => {
          const old = data(await tx.get(target))
          if (old.ownerId !== fields.ownerId || old.status !== 'active') {
            throw new Error('You can only edit your own active items.')
          }
          tx.update(target, fields)
        })
      } else {
        await setDoc(target, { ...fields, createdAt: serverTimestamp() })
      }

      const candidates = await getDocs(query(items, where('wants', 'array-contains', category)))
      const own = { ...fields, id: target.id }
      await Promise.all(
        candidates.docs
          .filter((d) => canMatch(own, record<Listing>(d)))
          .map((d) => discover(target.id, d.id)),
      )
      return target.id
    },

    async deleteListing(id) {
      const item = doc(items, id)
      const ownerId = uid()
      await runTransaction(db, async (tx) => {
        const old = data(await tx.get(item))
        if (old.ownerId !== ownerId || old.status !== 'active') {
          throw new Error('You can only delete your own active items.')
        }
        // A redacted tombstone prevents reusing the same document ID in someone else's chat.
        tx.set(item, {
          ownerId,
          status: 'deleted',
          createdAt: old.createdAt,
          updatedAt: serverTimestamp(),
        })
      })
    },

    accept: (id) => decide(id, 'accept'),
    decline: (id) => decide(id, 'decline'),
    complete: (id) => decide(id, 'complete'),

    async rate(id, stars) {
      if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new Error('Choose 1 to 5 stars.')
      const fromId = uid()
      const review = doc(people, fromId, 'ratings', id)
      await runTransaction(db, async (tx) => {
        const [pair, existing] = await Promise.all([tx.get(doc(pairs, id)), tx.get(review)])
        const match = record<Pair>(pair)
        const toId = match.userIds.find((user) => user !== fromId)
        if (!toId || match.status !== 'completed' || !match.userIds.includes(fromId)) {
          throw new Error('You can only rate a completed swap.')
        }
        if (existing.exists()) throw new Error('You already rated this swap.')
        tx.set(review, { matchId: id, fromId, toId, stars })
        // The private index lets profile rules verify this exact review without
        // publishing its author or the swap identifier on the recipient's profile.
        tx.set(doc(people, fromId, 'ratingIndex', toId), { matchId: id })
        tx.update(doc(people, toId), { ratingCount: increment(1), ratingTotal: increment(stars) })
      })
    },

    async sendMessage(id, text, photo = '') {
      const body = text.trim()
      if (!body && !photo) throw new Error('Enter a message or attach a photo.')
      await addDoc(collection(pairs, id, 'messages'), {
        senderId: uid(),
        text: body,
        photo,
        createdAt: serverTimestamp(),
      })
    },

    async upload(file, kind, id) {
      if (kind === 'chats' && !id) throw new Error('Choose a match first.')
      const folder = kind === 'chats' ? 'chats/' + id : kind
      // Generate an ID locally without creating an additional document.
      const imageId = doc(items).id
      const path = [folder, uid(), imageId + '.jpg'].join('/')
      const uploaded = await uploadBytes(ref(storage, path), file, { contentType: file.type })
      return getDownloadURL(uploaded.ref)
    },
  }
}
