import { Check } from 'lucide-react'
import type { Listing } from '../data/types'
import { Picture } from './Common'

export function ListingChoice({
  item,
  label,
  selected,
  subtitle,
  onClick,
}: {
  item: Listing
  label: string
  selected: boolean
  subtitle: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label + ' ' + item.name}
      className="listing-choice"
      aria-pressed={selected}
      onClick={onClick}
    >
      <Picture className="thumbnail" src={item.photo} alt="" />
      <span className="min-w-0">
        <strong className="block truncate">{item.name}</strong>
        <span className="block truncate text-sm muted">{subtitle}</span>
      </span>
      <span className="choice-tick">{selected && <Check size={15} strokeWidth={3} />}</span>
    </button>
  )
}
