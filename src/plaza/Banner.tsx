import { Play, Radio, Users, KeyRound } from 'lucide-react'
import { useApp } from '../state'

export function Banner({ compact = false }: { compact?: boolean }) {
  const { go, repo, data } = useApp()
  if (repo.plaza && !data.demoUsername)
    return (
      <section
        className={'village-banner' + (compact ? ' compact' : '')}
        aria-label="Live gift exchange"
      >
        <div className="town-copy">
          <span className="eyebrow">
            <Radio size={17} /> Live multiplayer
          </span>
          <h2>
            Explore the <span>gift village</span>
          </h2>
          {!compact && (
            <p>Walk the market together, visit a friend's stall and pick a gift you’d like to swap.</p>
          )}
          <div className="plaza-cta">
            <button className="btn" onClick={() => go('live')}>
              <Users size={17} />
              Open live rooms
            </button>
            <button className="btn" onClick={() => go('live', 'join')}>
              <KeyRound size={17} />
              Join by code
            </button>
          </div>
        </div>
        <img
          src="/village.webp"
          alt="Market stalls by the canal in the walkable gift village"
          fetchPriority="high"
        />
      </section>
    )
  return (
    <section aria-label="Live gift exchange" className={'plaza-banner' + (compact ? ' short' : '')}>
      <div className="plaza-copy">
        <div className="eyebrow">
          <Radio size={18} /> Live rooms
        </div>
        <h2>
          Swap together <span>in 3D.</span>
        </h2>
        {!compact && (
          <p>
            Invite friends, pick the gifts you want and watch them travel from one screen to the next.
          </p>
        )}
        <div className="plaza-cta">
          <button className="btn" onClick={() => go('live')}>
            <Users size={18} />
            Open live rooms
          </button>
          <button className="btn" onClick={() => go('live', 'show')}>
            <Play size={16} fill="currentColor" />
            Watch demo
          </button>
        </div>
      </div>
      <div className="plaza-art" aria-hidden="true">
        <img src="/plaza.webp" alt="" fetchPriority="high" />
        <svg viewBox="0 0 500 300" fill="none">
          <path
            d="M24 151C-16 110 69 69 61 126S-12 33 122 46M382 258C457 259 515 212 456 206S482 300 502 126"
            stroke="#fff"
            strokeWidth="3"
            strokeDasharray="5 9"
            strokeLinecap="round"
          />
          <path
            fill="#fff"
            d="M99 201q0 16 15 16-15 2-15 17-2-15-16-17 14 0 16-16M429 38q1 20 18 22-17 2-18 21-3-19-21-21 18-2 21-22"
          />
          <path
            stroke="#7855ec"
            strokeLinecap="round"
            strokeWidth="6"
            d="m53 177-14 3m25 14-9 9M458 114l9-9M466 131l15-2"
          />
        </svg>
      </div>
    </section>
  )
}
