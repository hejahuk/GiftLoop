import { useState } from 'react'
import { Star } from 'lucide-react'
import type { Profile } from '../data/types'
import { useApp, firstName, type Pair } from '../state'
import { ErrorNotice, Spinner, useAction } from './Common'

export function Score({ person }: { person: Profile }) {
  const { data } = useApp()
  const ratings = data.ratings?.filter((r) => r.toId === person.id) ?? []
  const total = person.ratingTotal ?? ratings.reduce((sum, r) => sum + r.stars, 0)
  const count = person.ratingCount ?? ratings.length
  return count === 0 ? null : (
    <span className="inline-flex gap-1.5 items-center text-sm mt-1 font-semibold">
      <Star size={15} fill="#f6b93c" stroke="#a86d05" />
      {(total / count).toFixed(1)}
      <span className="muted font-normal">
        ({count} {count === 1 ? 'rating' : 'ratings'})
      </span>
    </span>
  )
}

export function RatePartner({ pair }: { pair: Pair }) {
  const { me, data, repo } = useApp()
  const { match, partner } = pair
  const given = data.ratings?.find((r) => r.fromId === me.id && r.matchId === match.id)
  const [selected, setSelected] = useState(0)
  const { busy, run, error } = useAction()
  return (
    <section className="text-center">
      <h3>
        {given
          ? 'Your rating for ' + firstName(partner)
          : 'How was your swap with ' + firstName(partner) + '?'}
      </h3>
      <div
        className="flex items-center justify-center mt-2"
        role="group"
        aria-label="Rating out of five"
      >
        {[1, 2, 3, 4, 5].map((n) => {
          const lit = n <= (given?.stars ?? selected)
          const star = (
            <Star
              size={26}
              strokeWidth={1.55}
              fill={lit ? '#f6b93c' : 'transparent'}
              stroke={lit ? '#ae7718' : '#85988c'}
            />
          )
          return given ? (
            <span className="p-2" key={n}>
              {star}
            </span>
          ) : (
            <button
              className="p-2 rounded-xl"
              key={n}
              aria-pressed={n === selected}
              aria-label={n + (n === 1 ? ' star' : ' stars')}
              disabled={busy}
              onClick={() => setSelected(n)}
            >
              {star}
            </button>
          )
        })}
      </div>
      {given ? (
        <span className="text-sm muted">{given.stars} out of 5 stars</span>
      ) : (
        <>
          <p className="muted text-sm my-2">
            Ratings are final. Only the average and count appear on a profile.
          </p>
          <button
            className="btn small"
            disabled={!selected || busy}
            onClick={() => run(() => repo.rate(match.id, selected))}
          >
            {busy && <Spinner />}Submit rating
          </button>
        </>
      )}
      <ErrorNotice error={error} />
    </section>
  )
}
