import { discover } from '../src/data/loops'
import { createSeed } from '../src/data/seed'
const seed = createSeed()
for (const n of [100, 1000, 5000, 10000]) {
  const data = {
    profiles: Array.from({ length: n }, (_, i) => ({ ...seed.profiles[0], id: String(i) })),
    listings: Array.from({ length: n }, (_, i) => ({
      ...seed.listings[0],
      id: 'i' + i,
      ownerId: String(i),
      category: String(i % 64),
      wants: [String((i + 1) % 64), String((i + 2) % 64), String((i + 63) % 64)],
    })),
    matches: [],
  }
  const samples: number[] = []
  let loops = 0,
    visits = 0,
    capped = false
  for (let i = 0; i < 25; i++) {
    const start = performance.now()
    const result = discover(data, { viewer: '0', min: 3 })
    if (i >= 5) samples.push(performance.now() - start)
    loops = result.loops.length
    visits = result.visits
    capped = result.truncated
  }
  samples.sort((a, b) => a - b)
  console.log([n, loops, visits, capped, samples[9].toFixed(2), samples[18].toFixed(2)].join(' | '))
}
