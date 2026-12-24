// End-to-end smoke check against the local Firebase Auth + Firestore Emulator Suite
// using the actual Spark-only ClientFirestoreStore and domain modules bundled into the web app.
// Run with:
//   firebase emulators:exec --project giftloop-hejahuk --only auth,firestore "npx.cmd tsx scripts/verify-emulators.ts"

import assert from 'node:assert/strict'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth'
import { connectFirestoreEmulator, doc, getDoc, getFirestore, updateDoc } from 'firebase/firestore'
import {
  act,
  meet,
  publish,
  snapshot,
  unwrap,
} from '../src/data/backend/marketplace'
import { roomAction, walk } from '../src/data/backend/plaza'
import { ClientFirestoreStore, fetchMediaDataUrl, uploadMediaDoc } from '../src/data/backend/store'
import { mediaIdFromRef } from '../src/data/backend/constants'

const config = {
  apiKey: 'demo-api-key',
  authDomain: 'giftloop-hejahuk.firebaseapp.com',
  projectId: 'giftloop-hejahuk',
  appId: '1:297935294685:web:14b9a9a07ed4cfca268b34',
}

function makeClient(name: string) {
  const app = initializeApp(config, name)
  const auth = getAuth(app)
  const db = getFirestore(app)
  connectAuthEmulator(auth, `http://127.0.0.1:${process.env.AUTH_EMU_PORT ?? 9099}`, { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', Number(process.env.FIRESTORE_EMU_PORT ?? 8080))
  const store = new ClientFirestoreStore(db, () => auth.currentUser?.uid ?? '')
  return { auth, db, store }
}

const TINY_JPEG_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='

async function main() {
  const a = makeClient('client-a')
  const b = makeClient('client-b')
  const c = makeClient('client-c')

  const uidA = (await signInAnonymously(a.auth)).user.uid
  const uidB = (await signInAnonymously(b.auth)).user.uid
  const uidC = (await signInAnonymously(c.auth)).user.uid
  console.log('Signed in anonymous users:', uidA, uidB, uidC)

  await act(a.store, uidA, 'init', { name: 'Alice' })
  await act(b.store, uidB, 'init', { name: 'Bob' })
  await act(c.store, uidC, 'init', { name: 'Carol' })

  // 1. Private profile rules enforced
  await assert.rejects(getDoc(doc(a.db, 'user_private', uidB)))
  console.log('PASS: user_private/{uid} denied to other users')

  // 2. Upload compressed JPEG media docs & verify cross-user item media read works
  const mediaA = await uploadMediaDoc(a.db, uidA, 'items', TINY_JPEG_DATA_URL)
  const mediaB = await uploadMediaDoc(b.db, uidB, 'items', TINY_JPEG_DATA_URL)
  const resolved = await fetchMediaDataUrl(b.db, mediaIdFromRef(mediaA))
  assert.equal(resolved, TINY_JPEG_DATA_URL)
  console.log('PASS: Firestore media upload and cross-user item photo read')

  // 3. Publish regular listings, verify signals, match, private chat, and dual-receipt handover
  await publish(a.store, uidA, {
    name: 'Camera',
    category: 'Camera',
    wants: ['Book', 'Mug', 'Toy'],
    condition: 'Good',
    description: 'Nice camera',
    photo: mediaA,
    angles: [],
  })
  await publish(b.store, uidB, {
    name: 'Book',
    category: 'Book',
    wants: ['Camera', 'Mug', 'Toy'],
    condition: 'Good',
    description: 'Nice book',
    photo: mediaB,
    angles: [],
  })

  assert.ok((await getDoc(doc(a.db, 'signals_catalog', 'public'))).exists())
  assert.ok((await getDoc(doc(a.db, 'signals_users', uidA))).exists())
  await assert.rejects(getDoc(doc(a.db, 'signals_users', uidB)))
  console.log('PASS: Signal docs readable only by authorized owners')

  const snapA = await snapshot(a.store, uidA)
  assert.equal(snapA.matches.length, 1)
  const match = snapA.matches[0]

  // Chat privacy check
  await act(a.store, uidA, 'message', { id: match.id, text: 'Meet at 3pm?' })
  assert.equal((await snapshot(b.store, uidB)).messages[0].text, 'Meet at 3pm?')
  assert.equal((await snapshot(c.store, uidC)).messages.length, 0)
  await assert.rejects(act(c.store, uidC, 'message', { id: match.id, text: 'Intruder' }))
  console.log('PASS: Chat privacy enforced by firestore.rules')

  // Dual approval + dual handover receipts
  await act(a.store, uidA, 'accept', { id: match.id, revision: match.revision })
  await act(b.store, uidB, 'accept', { id: match.id, revision: match.revision })
  const confirmed = (await snapshot(b.store, uidB)).matches[0]
  assert.equal(confirmed.status, 'confirmed')
  assert.equal(
    await meet(a.store, uidA, 'receipt', { id: match.id, revision: confirmed.revision, items: confirmed.itemIds }),
    'recorded',
  )
  assert.equal(
    await meet(b.store, uidB, 'receipt', { id: match.id, revision: confirmed.revision, items: confirmed.itemIds }),
    'completed',
  )
  console.log('PASS: Atomic accept + dual-receipt handover completed')

  // 4. Mystery Box privacy check: sealed before completion/unwrap, revealed only after unwrap!
  const mysteryMediaA = await uploadMediaDoc(a.db, uidA, 'mystery', TINY_JPEG_DATA_URL)
  const mysteryMediaB = await uploadMediaDoc(b.db, uidB, 'mystery', TINY_JPEG_DATA_URL)
  const boxA = await publish(a.store, uidA, {
    name: 'Secret Watch',
    category: 'Watch',
    wants: ['Mug'],
    condition: 'New',
    description: 'Surprise inside',
    mystery: 'S$25–49',
    photo: mysteryMediaA,
    angles: [],
  })
  await publish(b.store, uidB, {
    name: 'Secret Mug',
    category: 'Mug',
    wants: ['Watch'],
    condition: 'New',
    description: 'Hand-painted',
    mystery: 'S$25–49',
    photo: mysteryMediaB,
    angles: [],
  })

  // Bob CANNOT read Alice's mystery box secret doc or media doc before unwrap
  await assert.rejects(getDoc(doc(b.db, 'box_contents', boxA)))
  await assert.rejects(getDoc(doc(b.db, 'media', mediaIdFromRef(mysteryMediaA))))
  const sealedView = (await snapshot(b.store, uidB)).listings.find((l) => l.id === boxA)!
  assert.equal(sealedView.name, 'Mystery box · Watch')
  assert.equal(sealedView.photo, '')
  console.log('PASS: Mystery box secret denied before unwrap')

  const boxMatch = (await snapshot(a.store, uidA)).matches.find((m) => m.itemIds.includes(boxA))!
  await act(a.store, uidA, 'accept', { id: boxMatch.id, revision: boxMatch.revision })
  await act(b.store, uidB, 'accept', { id: boxMatch.id, revision: boxMatch.revision })
  await meet(a.store, uidA, 'receipt', { id: boxMatch.id, revision: boxMatch.revision, items: boxMatch.itemIds })
  await meet(b.store, uidB, 'receipt', { id: boxMatch.id, revision: boxMatch.revision, items: boxMatch.itemIds })
  await unwrap(b.store, uidB, boxMatch.id)
  const revealed = (await snapshot(b.store, uidB)).listings.find((l) => l.id === boxA)!
  assert.equal(revealed.name, 'Secret Watch')
  assert.equal(revealed.photo, TINY_JPEG_DATA_URL)
  console.log('PASS: Mystery box revealed after completion and unwrap')

  // 5. Live room create / join / walk
  const room = (await roomAction(a.store, uidA, 'create', {
    name: 'Alice',
    title: 'Spark Plaza',
    theme: 'plaza',
    capacity: 8,
    listed: false,
    village: 2,
  })) as { code: string; stream: string }
  await roomAction(b.store, uidB, 'join', { code: room.code, name: 'Bob', village: 2 })
  const wave = { kind: 'wave', at: Date.now() } as const
  assert.equal(await walk(b.store, uidB, room.stream, 4, 2, 0.5, wave), true)
  const got = (await roomAction(a.store, uidA, 'get', { code: room.code, village: 2 })) as {
    people: { step?: { x: number; seat: string; gesture?: typeof wave } }[]
  }
  assert.equal(got.people[1].step?.x, 4)
  assert.deepEqual(got.people[1].step?.gesture, wave)
  const step = doc(b.db, 'room_steps', room.stream, 'seats', got.people[1].step!.seat)
  await assert.rejects(updateDoc(step, { gesture: { ...wave, kind: 'unknown' } }), { code: 'permission-denied' })
  await assert.rejects(updateDoc(step, { gesture: { ...wave, at: 0 } }), { code: 'permission-denied' })
  console.log('PASS: Live room create/join/walk verified')

  console.log('\nALL SPARK EMULATOR SMOKE CHECKS PASSED')
  process.exit(0)
}

main().catch((err) => {
  console.error('SPARK EMULATOR SMOKE CHECK FAILED:', err)
  process.exit(1)
})
