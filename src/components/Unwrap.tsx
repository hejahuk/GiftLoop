import { useRef, useState } from 'react'
import { ChevronsRight, Gift } from 'lucide-react'
import { useApp } from '../state'
import { ErrorNotice, Spinner, useAction } from './Common'

export function Unwrap({ id }: { id: string }) {
  const { repo } = useApp()
  const { busy, error, run } = useAction()
  const start = useRef<number | null>(null)
  const [pull, setPull] = useState(0)
  const open = () =>
    run(async () => {
      try {
        await repo.unwrap(id)
      } finally {
        setPull(0)
      }
    })
  return (
    <div className="gift-reveal">
      <h3>Your gift is ready</h3>
      <div
        className="tear-strip"
        aria-label="Swipe right to unwrap"
        onPointerDown={(e) => {
          if (busy || !e.isPrimary) return
          e.currentTarget.setPointerCapture(e.pointerId)
          start.current = e.clientX
        }}
        onPointerMove={(e) => {
          if (start.current !== null && e.isPrimary)
            setPull(Math.max(0, Math.min(1, (e.clientX - start.current) / e.currentTarget.clientWidth)))
        }}
        onLostPointerCapture={() => {
          start.current = null
          setPull(0)
        }}
        onPointerUp={(e) => {
          if (
            start.current !== null &&
            e.isPrimary &&
            e.clientX - start.current > e.currentTarget.clientWidth * 0.45
          )
            void open()
        }}
      >
        <Gift size={25} />
        <span style={{ transform: 'translateX(' + (busy ? 100 : pull * 100) + '%)' }}>
          <ChevronsRight size={20} />
          Swipe right to unwrap
        </span>
      </div>
      <button className="btn small" disabled={busy} onClick={() => void open()}>
        {busy ? <Spinner /> : <Gift size={17} />}Unwrap gift
      </button>
      <ErrorNotice error={error} />
    </div>
  )
}
