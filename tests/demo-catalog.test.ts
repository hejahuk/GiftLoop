import assert from 'node:assert/strict'
import { test } from 'node:test'
import { availableSample, demoProfiles } from '../src/data/presenters'
test('demo profiles can offer distinct follow-up items without duplicating reserved stock', () => {
  const categories = new Set<string>()
  for (const p of demoProfiles) {
    assert.equal(availableSample(p.username, [])?.title, p.title)
    assert.equal(availableSample(p.username, [{ category: p.category, status: 'active' }]), undefined)
    const reserved = { category: p.category, status: 'reserved' } as const
    const next = availableSample(p.username, [reserved])!
    assert.ok(next && !demoProfiles.some((x) => x.category === next.category))
    categories.add(next.category)
    assert.equal(
      availableSample(p.username, [reserved, { category: next.category, status: 'swapped' }]),
      undefined,
    )
  }
  assert.equal(categories.size, 4)
  assert.equal(availableSample(null, []), undefined)
})
