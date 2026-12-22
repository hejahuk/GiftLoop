import { ChevronRight } from 'lucide-react'
import { useApp, type Pair } from '../state'

// Keep the newest arrangement on the card. Each earlier agreement still opens
// its own swap and chat. Pending offers and non-demo trades always stand alone.
export function demoTrades(pairs: Pair[], demo?: string | null) {
  const first = new Map<string, Pair>()
  const earlier = new Map<string, Pair[]>()
  const grouped = new Set<string>()
  if (demo)
    for (const p of pairs) {
      if (p.match.status !== 'confirmed' || p.loop || p.bundle || p.mine.mystery || p.theirs.mystery)
        continue
      const key = JSON.stringify([
        p.partner.id,
        p.mine.demoCopyOf ?? p.mine.id,
        p.theirs.demoCopyOf ?? p.theirs.id,
      ])
      const primary = first.get(key)
      if (!primary) {
        first.set(key, p)
        continue
      }
      const id = primary.match.id
      earlier.set(id, [...(earlier.get(id) ?? []), p])
      grouped.add(p.match.id)
    }
  return { earlier, grouped }
}

export function EarlierTrades({ trades }: { trades?: Pair[] }) {
  const { open } = useApp()
  if (!trades?.length) return null
  return (
    <details className="border-t border-[var(--line)] px-4 py-3 text-sm">
      <summary className="cursor-pointer font-semibold text-[var(--green)]">
        Other arrangements ({trades.length})
      </summary>
      {trades.map(({ match, mine, theirs }) => (
        <button
          key={match.id}
          className="row-link"
          onClick={() => open({ kind: 'swap', id: match.id })}
        >
          <span className="min-w-0 break-words">
            {mine.name} ↔ {theirs.name}
          </span>
          <ChevronRight className="ml-auto" size={16} />
        </button>
      ))}
    </details>
  )
}
