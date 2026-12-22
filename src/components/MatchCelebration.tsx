import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { type Pair, useApp } from '../state'
import { Picture } from './Common'
import './celebration.css'

// Mount in the current dialog's top layer if the last approval happened in
// the Swap Room. A background confirmation can appear on the regular page.
export function MatchCelebration() {
  const { pairs, me } = useApp()
  const before = useRef(pairs)
  const [moment, show] = useState<{ pair: Pair; host: Element }>()
  useEffect(() => {
    const wasPending = new Set(
      before.current.filter((p) => p.match.status === 'pending').map((p) => p.match.id),
    )
    before.current = pairs
    const pair = pairs.find(
      (p) => !p.loop && p.match.status === 'confirmed' && wasPending.has(p.match.id),
    )
    if (!pair) return
    const room = document.querySelector('dialog[open]')
    if (!me.notifyMatches && !room) return
    show({ pair, host: room ?? document.body })
  }, [pairs, me.notifyMatches])
  useEffect(() => {
    if (moment) {
      const timer = setTimeout(() => show(undefined), 1700)
      return () => clearTimeout(timer)
    }
  }, [moment])
  if (!moment) return null
  const { pair, host } = moment
  return createPortal(
    <div className="match-celebration" role="status" key={pair.match.id}>
      <div aria-hidden="true">
        <Picture src={pair.mine.photo} alt="" />
        <Picture src={pair.theirs.photo} alt="" />
        <svg viewBox="0 0 104 58" fill="none" strokeWidth="8" strokeLinecap="round">
          <path
            stroke="#ffe2ac"
            pathLength="1"
            d="M52 29 C32 -2 8 2 8 29 S32 60 52 29 S96 -2 96 29 S72 60 52 29"
          />
          <path stroke="#ff8476" pathLength="1" d="M52 29 C72 -2 96 2 96 29 S72 60 52 29" />
        </svg>
      </div>
      <strong>It’s a swap!</strong>
    </div>,
    host,
  )
}
