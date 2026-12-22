import { useRef, useState } from 'react'
import { ArrowRightLeft, Heart, RotateCcw, X } from 'lucide-react'
import type { Listing, Profile } from '../data/types'
import { firstName, useApp } from '../state'
import { Avatar, Empty, Picture } from './Common'

type Action = 'Skip' | 'Save' | 'Interested'
const origin = { x: 0, y: 0 }
function direction(x: number, y: number): Action | undefined {
  if (Math.abs(y) > Math.abs(x)) return y < -58 ? 'Save' : undefined
  if (Math.abs(x) > 62) return x > 0 ? 'Interested' : 'Skip'
}
export function SwipeDeck({
  entries,
  save,
  busy,
}: {
  entries: { item: Listing; owner: Profile }[]
  save: (id: string, value: boolean, done: () => void) => void
  busy: boolean
}) {
  const { open } = useApp()
  const [passed, setPassed] = useState<string[]>([])
  const start = useRef<{ x: number; y: number; pointer: number; id: string }>(null)
  const [offset, setOffset] = useState(origin)
  const stack = entries.filter(({ item }) => !passed.includes(item.id))
  if (!stack.length)
    return (
      <Empty
        title="You’ve seen them all"
        icon={RotateCcw}
        action={
          <button className="btn" onClick={() => setPassed([])}>
            Start again
          </button>
        }
      >
        Browse your saved items or go through this deck again.
      </Empty>
    )
  const { item, owner } = stack[0]
  const action = direction(offset.x, offset.y)
  const view = () => open({ kind: 'explore', id: item.id })
  function decide(choice: Action) {
    if (busy) return
    const next = () => setPassed((old) => [...old, item.id])
    if (choice === 'Save') return save(item.id, true, next)
    if (choice === 'Interested') view()
    next()
  }
  return (
    <section className="deck" aria-label="Swipe to Swap">
      <div className="flex items-center justify-between mb-3">
        <h2>Swipe to Swap</h2>
        <span className="text-sm muted">{stack.length} left</span>
      </div>
      <div className="deck-stack">
        {stack[1] && <div className="deck-back" />}
        <article
          key={item.id}
          className="deck-front"
          style={{
            transform:
              'translate(' + offset.x + 'px,' + offset.y + 'px) rotate(' + offset.x / 14 + 'deg)',
          }}
          onPointerDown={(e) => {
            if (!e.isPrimary || busy || e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            start.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, id: item.id }
          }}
          onPointerMove={(e) => {
            if (start.current?.pointer === e.pointerId)
              setOffset({ x: e.clientX - start.current.x, y: e.clientY - start.current.y })
          }}
          onLostPointerCapture={() => {
            start.current = null
            setOffset(origin)
          }}
          onPointerUp={(e) => {
            const down = start.current
            start.current = null
            setOffset(origin)
            if (!down || down.pointer !== e.pointerId || down.id !== item.id) return
            const x = e.clientX - down.x,
              y = e.clientY - down.y
            const choice = direction(x, y)
            if (choice) decide(choice)
            else if (Math.hypot(x, y) < 8) view()
          }}
        >
          <Picture className={item.sealed ? 'wrapped' : ''} src={item.photo} alt={item.name} />
          <div className="deck-caption">
            <div className="flex gap-2 items-center">
              <Avatar person={owner} size={24} />
              <span className="truncate">
                {firstName(owner)} · {item.condition}
              </span>
            </div>
            <h2>{item.name}</h2>
            <p className="truncate">
              {item.wants.length ? 'Wants ' + item.wants.join(', ') : 'Wants specific listings'}
            </p>
          </div>
          {action && <strong className={'deck-hint ' + action}>{action}</strong>}
        </article>
      </div>
      <div className="deck-actions">
        {(
          [
            ['Skip', X, '←'],
            ['Save', Heart, '↑'],
            ['Interested', ArrowRightLeft, '→'],
          ] as const
        ).map(([label, Icon, arrow]) => (
          <button key={label} disabled={busy} onClick={() => decide(label)}>
            <span>
              <Icon size={22} />
            </span>
            <div>
              {label === 'Interested' && label}
              <b aria-hidden="true"> {arrow} </b>
              {label !== 'Interested' && label}
            </div>
          </button>
        ))}
      </div>
    </section>
  )
}
