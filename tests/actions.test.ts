import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Scene, MeshStandardMaterial } from 'three'
import { activeGesture, jumpHeight, perform } from '../src/plaza/actions'
import { makeAvatar } from '../src/plaza/avatar'
import { Motion } from '../src/plaza/motion'
import { Walker } from '../src/plaza/walk'

test('a late jump plays once on arrival even if another movement update follows', () => {
  const walker = new Walker({ id: 'a', plot: 0, name: 'A', gift: '', wants: [] })
  const at = Date.now()
  const jump = { kind: 'jump', at } as const
  const packet = { ...walker.pose, seat: 'b', stamp: at + 1200, gesture: jump }
  walker.receive(packet, at + 1600)
  walker.receive({ ...packet, stamp: at + 1500 }, at + 1850)
  assert.deepEqual(walker.others.get('b')?.playback, { kind: 'jump', at: at + 1600 })
  walker.receive({ ...packet, seat: 'c' }, at + 7000)
  assert.equal(walker.others.get('c')?.playback, undefined)
  for (const skew of [-8000, 8000]) {
    const receiver = new Walker({ id: 'd', plot: 3, name: 'D', gift: '', wants: [] })
    receiver.receive(packet, at + skew, true)
    assert.equal(receiver.others.get('b')?.playback?.at, at + skew)
  }
})

test('jump pushes off, follows a gravity arc and ends at ground height', () => {
  assert.equal(jumpHeight(0.1), 0)
  assert.ok(Math.abs(jumpHeight(0.47) - 0.6715) < 0.001)
  assert.ok(Math.abs(jumpHeight(0.2) - jumpHeight(0.74)) < 1e-6)
  assert.equal(jumpHeight(1), 0)
})

test('remote actions expire and a shared rig cannot leak a wave to the next player', () => {
  const wave = { kind: 'wave', at: 5000 } as const
  assert.equal(activeGesture(wave, 5050), wave)
  assert.equal(activeGesture(wave, 4900), undefined)
  assert.equal(activeGesture(wave, 7000), undefined)
  assert.equal(activeGesture(undefined, 5050), undefined)
  const avatar = makeAvatar(new Scene(), new MeshStandardMaterial(), 0)
  const idle = new Motion()
  idle.apply(avatar, 0, false)
  perform(avatar, 'wave', 540, false)
  assert.ok(avatar.arms[1].upper.rotation.z > 1.9)
  idle.apply(avatar, 0, false)
  assert.equal(avatar.arms[1].lower.rotation.z, 0)
  assert.ok(avatar.arms[1].upper.rotation.z < 0.2)
})
