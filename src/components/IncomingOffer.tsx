import type { Pair } from '../state'
import { Picture } from './Common'
import './incoming.css'

export function IncomingOffer({ pair }: { pair: Pair }) {
  const items = pair.bundle?.get ?? [pair.theirs]
  return (
    <span className="incoming-box" aria-hidden>
      {items.slice(0, 3).map((i) => (
        <Picture key={i.id} src={i.photo} alt="" />
      ))}
      <svg viewBox="0 0 60 32" fill="#f9b956">
        <path d="M7 7h46l-3 19q-.5 4-5 4H15q-4.5 0-5-4z" />
        <path d="M8 6h44l7 9H1z" fill="#ffda87" />
        <path d="M26 6h8v24h-8z" fill="#df554a" />
      </svg>
    </span>
  )
}
