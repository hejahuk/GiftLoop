import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { getAuth, signInAnonymously } from 'firebase/auth'
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'
import { getStorage, ref, uploadBytes } from 'firebase/storage'
import { createFirebaseRepo } from '../src/data/firestore'
import { matchId } from '../src/data/matching'
import type { ListingInput, Snapshot } from '../src/data/types'

const projectId = 'demo-giftloop'
const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })

test(
  'Firebase clients, real-time subscriptions, rules and competing swaps',
  {
    skip: !process.env.FIRESTORE_EMULATOR_HOST,
    timeout: 60000,
  },
  async (t) => {
    setLogLevel('error')
    const apps: FirebaseApp[] = []
    const stops: (() => void)[] = []
    const errors: Error[] = []
    t.after(async () => {
      stops.forEach((stop) => stop())
      await Promise.all(apps.map(deleteApp))
    })
    function client(name: string) {
      const app = initializeApp(
        {
          projectId,
          authDomain: projectId + '.firebaseapp.com',
          apiKey: 'emulator-only',
          storageBucket: projectId + '.appspot.com',
        },
        name,
      )
      apps.push(app)
      const repo = createFirebaseRepo(app, true)
      return { app, repo, db: getFirestore(app), auth: getAuth(app) }
    }

    async function join(name: string) {
      const user = client(name)
      const {
        user: { uid },
      } = await signInAnonymously(user.auth)
      let current: Snapshot | undefined
      stops.push(
        user.repo.subscribe(
          (next) => {
            current = next
          },
          (e) => errors.push(e),
        ),
      )
      async function waitFor(predicate: (snapshot: Snapshot) => boolean) {
        for (let i = 0; i < 300; ++i) {
          if (errors.length) throw errors[0]
          if (current && predicate(current)) return current
          await sleep(20)
        }
        assert.fail('Listener timeout for ' + name + ': ' + predicate.toString())
      }
      await waitFor((s) => s.uid === uid)
      await user.repo.editProfile({ name, location: 'City centre', notifyMessages: false })
      await waitFor((s) => s.profiles.some((p) => p.id === uid && p.name === name && !p.notifyMessages))
      const photo = await user.repo.upload(jpeg, 'items')
      function listing(category: string, ...wants: string[]): ListingInput {
        return { category, name: category, description: '', condition: 'Good', photo, wants }
      }
      return { ...user, uid, listing, waitFor }
    }

    const unauthenticated = client('guest')
    await assert.rejects(getDocs(collection(unauthenticated.db, 'listings')), {
      code: 'permission-denied',
    })
    const min = await join('Min')
    const alice = await join('Alice')
    const eve = await join('Eve')
    await assert.rejects(getDoc(doc(eve.db, 'preferences', min.uid)), { code: 'permission-denied' })
    await assert.rejects(updateDoc(doc(eve.db, 'profiles', min.uid), { name: 'Fake' }), {
      code: 'permission-denied',
    })
    await assert.rejects(uploadBytes(ref(getStorage(eve.app), 'items/' + min.uid + '/bad.jpg'), jpeg), {
      code: 'storage/unauthorized',
    })

    const avatar = await min.repo.upload(jpeg, 'profiles')
    await min.repo.editProfile({ photo: avatar })
    await alice.waitFor((s) => s.profiles.some((p) => p.id === min.uid && p.photo === avatar))

    const bottle = min.listing('Water bottle', 'Backpack', 'Power bank', 'Headphones')
    await assert.rejects(min.repo.saveListing({ ...bottle, wants: ['Bogus'] }), {
      code: 'permission-denied',
    })
    const a = await min.repo.saveListing(bottle)
    const self = await min.repo.saveListing(min.listing('Headphones', 'Water bottle'))
    await assert.rejects(
      updateDoc(doc(eve.db, 'listings', a), {
        name: 'Hijacked',
        updatedAt: serverTimestamp(),
      }),
      { code: 'permission-denied' },
    )
    async function forgePair(first: string, second: string) {
      const itemIds = [first, second].sort()
      const sources = await Promise.all(itemIds.map((id) => getDoc(doc(min.db, 'listings', id))))
      return setDoc(doc(min.db, 'matches', matchId(first, second)), {
        itemIds,
        userIds: sources.map((d) => d.get('ownerId')),
        accepted: [],
        versions: sources.map((d) => d.get('updatedAt')),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    }
    await assert.rejects(forgePair(a, self), { code: 'permission-denied' })
    const headphones = alice.listing('Headphones', 'Keyboard', 'Water bottle', 'Book')
    const b = await alice.repo.saveListing(headphones)
    await assert.rejects(forgePair(self, b), { code: 'permission-denied' })
    const ab = matchId(a, b)
    const isPending = (s: Snapshot) => s.matches.some((m) => m.id === ab && m.status === 'pending')
    const initial = await min.waitFor(isPending)
    await alice.waitFor(isPending)
    assert.ok(!initial.matches.some((m) => m.id === matchId(a, self)))
    const swap = doc(min.db, 'matches', ab)
    await assert.rejects(getDoc(doc(eve.db, 'matches', ab)), { code: 'permission-denied' })
    await assert.rejects(
      setDoc(doc(min.db, 'matches', 'duplicate'), {
        ...(await getDoc(swap)).data(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      { code: 'permission-denied' },
    )
    await assert.rejects(
      updateDoc(swap, {
        accepted: [alice.uid],
        updatedAt: serverTimestamp(),
      }),
      { code: 'permission-denied' },
    )

    await min.repo.sendMessage(ab, 'Can we meet near the library?')
    await alice.waitFor((s) =>
      s.messages.some((m) => m.senderId === min.uid && m.text.includes('library')),
    )
    await assert.rejects(eve.repo.sendMessage(ab, 'Uninvited'), { code: 'permission-denied' })
    await assert.rejects(getDocs(collection(eve.db, 'matches', ab, 'messages')), {
      code: 'permission-denied',
    })
    const picture = await alice.repo.upload(jpeg, 'chats', ab)
    await alice.repo.sendMessage(ab, '', picture)
    await min.waitFor((s) => s.messages.some((m) => m.photo === picture))
    await assert.rejects(eve.repo.upload(jpeg, 'chats', ab), { code: 'storage/unauthorized' })

    await min.repo.accept(ab)
    await assert.rejects(min.repo.accept(ab), /already accepted/)
    await assert.rejects(
      updateDoc(doc(alice.db, 'matches', ab), {
        status: 'confirmed',
        accepted: [min.uid, alice.uid],
        updatedAt: serverTimestamp(),
      }),
      { code: 'permission-denied' },
    )
    await assert.rejects(
      updateDoc(doc(min.db, 'listings', a), {
        status: 'reserved',
        swapId: ab,
        updatedAt: serverTimestamp(),
      }),
      { code: 'permission-denied' },
    )
    await alice.repo.saveListing({ ...headphones, condition: 'Fair' }, b)
    await min.waitFor((s) =>
      s.matches.some((m) => m.id === ab && m.status === 'pending' && !m.accepted.length),
    )
    await alice.repo.decline(ab)
    const declined = await min.waitFor((s) =>
      s.matches.some((m) => m.id === ab && m.status === 'declined'),
    )
    assert.equal(declined.listings.find((item) => item.id === a)?.status, 'active')
    await assert.rejects(min.repo.sendMessage(ab, 'No'), { code: 'permission-denied' })
    await min.repo.saveListing({ ...bottle, description: 'Blue lid' }, a)
    await alice.waitFor(isPending)
    const c = await eve.repo.saveListing(eve.listing('Backpack', 'Water bottle'))
    const ac = matchId(a, c)

    await min.repo.accept(ab)
    await min.repo.accept(ac)
    const results = await Promise.allSettled([alice.repo.accept(ab), eve.repo.accept(ac)])
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1, JSON.stringify(results))
    const winner = results[0].status === 'fulfilled' ? ab : ac
    const loser = winner === ab ? ac : ab
    const reserved = await min.waitFor(
      (s) =>
        s.matches.some((m) => m.id === winner && m.status === 'confirmed') &&
        s.matches.some((m) => m.id === loser && m.status === 'cancelled'),
    )
    assert.equal(
      reserved.listings.filter((item) => item.swapId === winner && item.status === 'reserved').length,
      2,
    )
    await assert.rejects(min.repo.deleteListing(a), /active/)
    const partner = winner === ab ? alice : eve
    const outsider = winner === ab ? eve : alice
    const profile = doc(min.db, 'profiles', partner.uid)
    const review = doc(min.db, 'profiles', min.uid, 'ratings', winner)
    const index = doc(min.db, 'profiles', min.uid, 'ratingIndex', partner.uid)
    function submitDirectly(stars: number, total = stars) {
      const batch = writeBatch(min.db)
      batch.set(review, { fromId: min.uid, toId: partner.uid, matchId: winner, stars })
      batch.set(index, { matchId: winner })
      batch.update(profile, { ratingCount: 1, ratingTotal: total })
      return batch.commit()
    }
    await assert.rejects(min.repo.rate(winner, 4), /completed swap/)
    await assert.rejects(submitDirectly(5), { code: 'permission-denied' })
    await min.repo.complete(winner)
    const completed = await min.waitFor(
      (s) =>
        s.matches.some((m) => m.id === winner && m.status === 'completed') &&
        s.listings.filter((item) => item.swapId === winner && item.status === 'swapped').length === 2,
    )
    assert.equal(completed.matches.filter((m) => m.status === 'completed').length, 1)
    await assert.rejects(min.repo.sendMessage(winner, 'Already completed'), {
      code: 'permission-denied',
    })
    // Both directions can be rated exactly once. Public statistics cannot be
    // inflated or rewritten, and even the recipient cannot read private IDs.
    for (const invalid of [0, 2.5, 6]) {
      await assert.rejects(min.repo.rate(winner, invalid), /1 to 5/)
      await assert.rejects(submitDirectly(invalid), { code: 'permission-denied' })
    }
    await assert.rejects(submitDirectly(2, 5), { code: 'permission-denied' })
    await assert.rejects(outsider.repo.rate(winner, 5), { code: 'permission-denied' })
    await assert.rejects(
      updateDoc(doc(min.db, 'profiles', min.uid), { ratingTotal: 5, ratingCount: 1 }),
      { code: 'permission-denied' },
    )
    const reviews = await Promise.allSettled([min.repo.rate(winner, 4), min.repo.rate(winner, 4)])
    assert.equal(reviews.filter((r) => r.status === 'fulfilled').length, 1, JSON.stringify(reviews))
    await min.waitFor(
      (s) => !!s.ratings?.some((r) => r.matchId === winner && r.toId === partner.uid && r.stars === 4),
    )
    await partner.repo.rate(winner, 5)
    await partner.repo.editProfile({ location: 'Near the library' })
    const publicData = await outsider.waitFor(
      (s) =>
        s.profiles.some(
          (p) =>
            p.id === partner.uid &&
            p.ratingCount === 1 &&
            p.ratingTotal === 4 &&
            p.location === 'Near the library',
        ) && s.profiles.some((p) => p.id === min.uid && p.ratingCount === 1 && p.ratingTotal === 5),
    )
    assert.deepEqual(publicData.ratings, [])
    await assert.rejects(getDoc(doc(partner.db, 'profiles', min.uid, 'ratings', winner)), {
      code: 'permission-denied',
    })
    await assert.rejects(getDoc(doc(outsider.db, 'profiles', min.uid, 'ratingIndex', partner.uid)), {
      code: 'permission-denied',
    })
    await assert.rejects(min.repo.rate(winner, 3), /already rated/)
    await assert.rejects(updateDoc(review, { stars: 1 }), { code: 'permission-denied' })
    await assert.rejects(updateDoc(profile, { ratingTotal: 8, ratingCount: 2 }), {
      code: 'permission-denied',
    })

    const mug = await min.repo.saveListing(min.listing('Mug', 'Laptop'))
    const laptop = await partner.repo.saveListing(partner.listing('Laptop', 'Mug'))
    const again = matchId(mug, laptop)
    await min.repo.accept(again)
    await partner.repo.accept(again)
    await partner.repo.complete(again)
    await min.repo.rate(again, 3)
    await outsider.waitFor((s) =>
      s.profiles.some((p) => p.id === partner.uid && p.ratingCount === 2 && p.ratingTotal === 7),
    )

    await min.repo.deleteListing(self)
    await min.waitFor((s) => !s.listings.some((item) => item.id === self))
    await min.repo.signOut!()
    await min.waitFor((s) => s.uid === '' && s.messages.length === 0)
    assert.deepEqual(errors, [])
  },
)
