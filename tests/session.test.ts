import test from 'node:test'
import assert from 'node:assert/strict'
import { sessionOptions } from '../src/data/session'

const projectId = 'giftloop-test'

test('secure web tabs persist room allow-list only while room is active and drop expired entries', () => {
  const tab = new Map<string, string>()
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => tab.get(key) ?? null,
      setItem: (key: string, value: string) => void tab.set(key, value),
      removeItem: (key: string) => void tab.delete(key),
    },
  })

  const first = sessionOptions(projectId, true, false)
  assert.equal(first.persistInTab, true)
  assert.equal(first.shouldResumeGuest(), false)

  first.rememberRoom('1234ABCD', Date.now() + 60_000)
  const reloaded = sessionOptions(projectId, true, false)
  assert.equal(reloaded.shouldResumeGuest(), true)

  // Expired room should clear recovery permission
  reloaded.rememberRoom('1234ABCD', Date.now() - 1000)
  assert.equal(reloaded.shouldResumeGuest(), false)
  assert.equal(tab.size, 0)

  // clearRooms wipes active allow-list
  reloaded.rememberRoom('5678EFGH', Date.now() + 60_000)
  assert.equal(reloaded.shouldResumeGuest(), true)
  reloaded.clearRooms()
  assert.equal(reloaded.shouldResumeGuest(), false)
  assert.equal(tab.size, 0)
})

test('native apps and insecure web pages keep sessions in memory only', () => {
  const native = sessionOptions(projectId, true, true)
  assert.equal(native.persistInTab, false)
  assert.equal(native.shouldResumeGuest(), false)

  const insecure = sessionOptions(projectId, false, false)
  assert.equal(insecure.persistInTab, false)
  assert.equal(insecure.shouldResumeGuest(), false)
})
