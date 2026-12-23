import { Play, Radio, KeyRound } from 'lucide-react'
import { useApp } from '../state'
import { useAction } from '../components/Common'

export function PlayTown({ small = false }: { small?: boolean }) {
  const { repo, go, me, data } = useApp()
  const { busy, run, error } = useAction()
  const api = repo.plaza
  if (!api) return null
  return (
    <>
      <button
        type="button"
        className={'btn play-town' + (small ? ' small village-link' : '')}
        disabled={busy}
        onClick={() =>
          void run(async () => {
            const source = location.hash
            const rooms = await api.list()
            if (source !== location.hash) return
            const room =
              rooms.find((r) => r.joined) ??
              (await api.request('create', {
                title: 'Riverside town',
                name: data.guest ? 'Guest' : me.name.trim().slice(0, 24) || 'Host',
                capacity: 100,
                theme: 'plaza',
                listed: false,
                sharePhoto: false,
              }))
            if ('code' in room && source === location.hash) go('live', room.code, true)
          })
        }
      >
        <Play size={18} fill="currentColor" />
        {busy ? 'Opening…' : 'Play'}
      </button>
      {error && (
        <span className="error-note" role="alert">
          {error}
        </span>
      )}
    </>
  )
}

export function Banner({ compact = false }: { compact?: boolean }) {
  const { go, repo } = useApp()
  if (!repo.plaza) return null
  return (
    <section
      className={'village-banner' + (compact ? ' compact' : '')}
      aria-label="Live gift exchange"
    >
      <div className="town-copy">
        <span className="eyebrow">
          <Radio size={17} /> Live multiplayer · Up to 100
        </span>
        <h2>
          Meet in <span>GiftLoop Town</span>
        </h2>
        {!compact && (
          <p>
            Walk the market and swap gifts with friends. Play resumes your room or starts a private
            town.
          </p>
        )}
        <div className="plaza-cta">
          <PlayTown />
          <button className="btn" onClick={() => go('live', 'join')}>
            <KeyRound size={17} />
            Join by code
          </button>
        </div>
      </div>
      <img src="/town.webp" alt="" fetchPriority="high" />
    </section>
  )
}
