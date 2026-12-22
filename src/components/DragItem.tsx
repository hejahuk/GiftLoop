import { useRef, useState, type ComponentProps } from 'react'
import { createPortal } from 'react-dom'
import type { Listing } from '../data/types'
import { Picture } from './Common'

// Pointer capture keeps touch, pen and mouse drags on the same path. The button
// remains a normal click/keyboard control. Only a matching drop zone can commit.
export function DragItem({
  item,
  zone,
  place,
  onDragChange,
  children,
  ...props
}: ComponentProps<'button'> & {
  item: Listing
  zone: string
  place: () => void
  onDragChange?: (v: boolean) => void
}) {
  const start = useRef<{ x: number; y: number; id: number }>(null)
  const moved = useRef(false)
  const [ghost, setGhost] = useState<{ x: number; y: number; parent: Element } | null>(null)
  function end() {
    start.current = null
    setGhost(null)
    onDragChange?.(false)
  }
  return (
    <>
      <button
        type="button"
        {...props}
        style={{ touchAction: 'none', userSelect: 'none' }}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return
          moved.current = false
          start.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const from = start.current
          if (
            !from ||
            from.id !== e.pointerId ||
            (!moved.current && Math.hypot(from.x - e.clientX, from.y - e.clientY) < 7)
          )
            return
          if (!moved.current) onDragChange?.(true)
          moved.current = true
          setGhost({
            x: e.clientX,
            y: e.clientY,
            parent: e.currentTarget.closest('dialog') ?? document.body,
          })
        }}
        onPointerUp={(e) => {
          if (start.current?.id !== e.pointerId) return
          const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]')
          if (moved.current && target?.getAttribute('data-drop') === zone) place()
          end()
        }}
        onLostPointerCapture={end}
        onClick={(e) => {
          if (!moved.current || e.detail === 0) props.onClick?.(e)
          moved.current = false
        }}
      >
        {children}
      </button>
      {ghost &&
        createPortal(
          <div className="item-ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden>
            <Picture src={item.photo} alt="" />
          </div>,
          ghost.parent,
        )}
    </>
  )
}
