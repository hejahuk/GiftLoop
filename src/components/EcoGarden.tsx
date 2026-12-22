import { useApp } from '../state'
import './garden.css'

const stages = [
  { swaps: 0, label: 'Seeds ready for planting' },
  { swaps: 1, label: 'A tiny sprout' },
  { swaps: 5, label: 'A leafy plant', goal: 'grow new leaves' },
  { swaps: 10, label: 'A flowering plant', goal: 'see your first flowers' },
  { swaps: 50, label: 'A garden in bloom', goal: 'grow a whole garden' },
]

function Flower() {
  return (
    <g fill="#ef5945">
      {[0, 72, 144, 216, 288].map((angle) => (
        <ellipse key={angle} cy="-8" rx="7" ry="9" transform={`rotate(${angle})`} />
      ))}
      <circle r="6" fill="#ffd56c" />
    </g>
  )
}

function Plant({ stage }: { stage: number }) {
  return (
    <>
      <path d="M 0 0 Q -1 -15 0 -37" fill="none" stroke="#195f48" strokeWidth="4" />
      <path d="M 0 -25 Q -36 -22 -39 -52 Q -3 -55 0 -25" fill="#32845b" />
      <path d="M -1 -12 Q 5 -45 36 -41 Q 31 -12 -1 -12" fill="#72ad53" />
      <path
        d="M0 -25 Q-13 -38 -27 -44 M0 -13 Q8 -24 24 -33"
        fill="none"
        stroke="#195f48"
        strokeWidth="2"
      />
      {stage >= 2 && (
        <>
          <path
            d="M0 -36 Q8 -58 0 -80 M3 -50 Q18 -64 28 -67"
            fill="none"
            stroke="#195f48"
            strokeWidth="4"
          />
          <path d="M3 -56 Q-24 -59 -25 -85 Q5 -82 3 -56" fill="#75ad51" />
          <path d="M4 -52 Q28 -59 35 -85 Q7 -84 4 -52" fill="#277853" />
        </>
      )}
      {stage >= 3 && (
        <g transform="translate(-1 -86)">
          <Flower />
        </g>
      )}
    </>
  )
}

function GardenArt({ stage }: { stage: number }) {
  return (
    <svg
      viewBox="0 0 182 150"
      preserveAspectRatio="xMaxYMax meet"
      role="img"
      aria-label={stages[stage].label}
    >
      <circle cx="136" cy="40" r="21" fill="#ffdc85" />
      <path
        d="M103 52q2-8 10-8a13 13 0 0 1 24 0q10-1 11 8 M15 36q1-6 8-6a10 10 0 0 1 19 0q7-1 8 6"
        fill="#fffdf3"
      />
      <path d="M17 150 Q73 124 118 93 T182 75 V150" fill="#c8e0b4" />
      <path d="M0 150 Q43 102 103 112 Q151 119 182 97 V150" fill="#a1c98a" />
      <path d="M31 150 Q69 123 99 130 T182 121 V150" fill="#79b275" />
      <ellipse cx="90" cy="126" rx="52" ry="8" fill="#44895c" opacity=".42" />
      <path d="M44 126Q49 114 64 115Q74 103 89 111Q108 103 119 117Q132 116 136 126Z" fill="#885740" />
      <path d="M45 126Q59 122 66 117Q82 115 93 116Q117 115 136 126" fill="#684132" />
      {stage === 0 ? (
        <g transform="translate(88 82) rotate(-14)">
          <rect x="-29" y="-38" width="58" height="76" rx="5" fill="#196348" />
          <path d="M-22 -30H22 M-22 30H22" stroke="#80ac83" strokeWidth="2" />
          <ellipse rx="22" ry="24" fill="#fff1cc" />
          <Flower />
          <path d="M29 46q4-10 11-5q-2 6-11 5 M40 52q5-10 11-5q-2 6-11 5" fill="#ffdc85" />
        </g>
      ) : (
        <g key={stage} className="garden-growth">
          {stage === 4 && (
            <>
              <g transform="translate(47 133) rotate(-15) scale(.68)">
                <Plant stage={3} />
              </g>
              <g transform="translate(145 129) rotate(14) scale(.81)">
                <Plant stage={3} />
              </g>
            </>
          )}
          <g transform={stage === 1 ? 'translate(88 117) scale(1.24)' : 'translate(88 117)'}>
            <Plant stage={stage} />
          </g>
        </g>
      )}
      <path
        fill="#316a4a"
        d="M6 150q-1-12 11-18q0 8-4 12q9-6 14-3l-9 9 M164 150q-4-17-14-18q1 11 9 18 M163 150q4-24 18-26q-3 17-18 26"
      />
      <path
        fill="#e7ad32"
        d="M34 65q1-8 6-9q-5 0-6-9q-1 9-6 9q5 1 6 9 M111 27q1-6 5-6q-4 0-5-6q0 6-5 6q5 0 5 6"
      />
      <g fill="#fff6b2">
        <circle cx="143" cy="107" r="2.6" />
        <circle cx="167" cy="96" r="2" />
        <circle cx="155" cy="100" r="2" />
        <circle cx="35" cy="135" r="2" />
      </g>
    </svg>
  )
}

export function EcoGarden() {
  const { pairs } = useApp()
  const total = pairs.filter(({ match }) => match.status === 'completed').length
  const stage = stages.filter(({ swaps }) => total >= swaps).length - 1
  const next = stages[stage + 1]
  const left = next && next.swaps - total
  return (
    <section className="eco-garden" aria-label="Eco Garden">
      <div aria-live="polite">
        <h2>Eco Garden</h2>
        <p>
          {total === 0
            ? 'Complete your first swap to grow a sprout.'
            : next
              ? `${left} more ${left === 1 ? 'swap' : 'swaps'} to ${next.goal}.`
              : 'Your garden is in full bloom!'}
        </p>
        <div className="garden-progress">
          {next && (
            <progress
              max={next.swaps}
              value={total}
              aria-label="Completed swaps toward the next milestone"
            />
          )}
          <span>
            {total}
            {next ? ' / ' + next.swaps : ' swaps'}
          </span>
        </div>
      </div>
      <GardenArt stage={stage} />
    </section>
  )
}
