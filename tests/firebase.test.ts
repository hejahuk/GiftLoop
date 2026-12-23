import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { swapDatabase } from './shared-db'

test('Spark Firebase config has no Cloud Functions or Storage and enforces Firestore rules', () => {
  const firestoreRules = readFileSync('firestore.rules', 'utf8')
  const firebaseJson = JSON.parse(readFileSync('firebase.json', 'utf8'))

  assert.equal(firebaseJson.functions, undefined)
  assert.equal(firebaseJson.storage, undefined)
  assert.equal(firebaseJson.firestore.rules, 'firestore.rules')
  assert.equal(firebaseJson.hosting.public, 'dist')

  assert.match(firestoreRules, /user_private\/\{uid\}/)
  assert.match(firestoreRules, /box_contents\/\{itemId\}/)
  assert.match(firestoreRules, /pairs\/\{matchId\}/)
  assert.match(firestoreRules, /messages\/\{msgId\}/)
  assert.match(firestoreRules, /media\/\{mediaId\}/)
  assert.match(firestoreRules, /room_steps\/\{stream\}/)
  assert.match(firestoreRules, /allow read, write: if false/)
})

test('Spark Firestore backend handles isolated data, signals, matching, and dual receipts', async (t) => {
  const { person, act, save, view, fileAllowed, store, completeAll } = await swapDatabase(t)
  const a = await person('A')
  const b = await person('B')
  const c = await person('C')

  await assert.rejects(act('', 'init', { name: 'Nope' }))
  const x = await save(a, 'Mug', ['Book'])
  const beforeCat = store.inspect().signalsCatalog
  const y = await save(b, 'Book', ['Mug'])
  assert.notEqual(store.inspect().signalsCatalog, beforeCat)

  const aSnap = await view(a)
  assert.equal(aSnap.matches.length, 1)
  const id = aSnap.matches[0].id
  assert.ok(aSnap.listings.find((i) => i.id === y))
  assert.equal((await view(c)).matches.length, 0)

  await assert.rejects(act(c, 'message', { id, text: 'hi' }))
  const chatPhoto = `${a}/chats/${id}/${crypto.randomUUID()}.jpg`
  assert.equal(await fileAllowed(a, chatPhoto), true)
  assert.equal(await fileAllowed(b, chatPhoto), true)
  assert.equal(await fileAllowed(c, chatPhoto), false)
  await act(a, 'message', { id, text: 'Meet tomorrow?', photo: chatPhoto })
  assert.equal((await view(b)).messages[0].text, 'Meet tomorrow?')

  // Competing match conflict resolution
  const z = await save(c, 'Book', ['Mug'])
  const competing = (await view(c)).matches.find((m) => m.itemIds.includes(z))!.id
  await act(a, 'accept', { id })
  await act(c, 'accept', { id: competing })
  await act(b, 'accept', { id })
  assert.equal((await view(a)).matches.find((m) => m.id === id)?.status, 'confirmed')
  assert.equal((await view(c)).matches.find((m) => m.id === competing)?.status, 'cancelled')
  assert.equal((await view(a)).listings.find((i) => i.id === x)?.status, 'reserved')

  // Cannot complete without both handover receipts
  await assert.rejects(act(a, 'complete', { id }))
  await completeAll(id, [a, b], [x, y].sort())
  assert.equal((await view(a)).listings.find((i) => i.id === x)?.status, 'swapped')
})
