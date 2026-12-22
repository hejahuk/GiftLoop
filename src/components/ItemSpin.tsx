import { useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Maximize2, Rotate3D, X } from 'lucide-react'
import type { Listing } from '../data/types'
import { compressPhoto, ErrorNotice, Modal, Picture, Spinner, useAction, usePreview } from './Common'
import './spin.css'

export type Angle = Blob | string
function Thumb({ angle }: { angle: Angle }) {
  const preview = usePreview(typeof angle === 'string' ? null : angle)
  return <Picture className="thumbnail" src={typeof angle === 'string' ? angle : preview} alt="" />
}

export function AngleEditor({
  angles,
  change,
  processing,
}: {
  angles: Angle[]
  change: (a: Angle[]) => void
  processing: (busy: boolean) => void
}) {
  const { busy, error, run } = useAction()
  return (
    <details className="angle-editor" open={angles.length > 0 || undefined}>
      <summary>
        <Rotate3D size={20} /> 3D item viewer{' '}
        <small>{angles.length ? angles.length + 1 + ' photos' : 'Optional'}</small>
      </summary>
      <p className="muted text-sm mt-2 mb-3">
        Start with your cover. Move around the item and add up to 11 more photos in order, keeping it
        centered.
      </p>
      <div className="flex gap-3 flex-wrap">
        {angles.map((a, i) => (
          <div key={i}>
            <button
              type="button"
              className="relative"
              key={i}
              aria-label={'Remove angle ' + (i + 2)}
              disabled={busy}
              onClick={() => change(angles.filter((_, j) => i !== j))}
            >
              <Thumb angle={a} />
              <X size={16} className="absolute right-0 top-0 rounded-full bg-white" />
            </button>
            {i > 0 && (
              <button
                type="button"
                className="icon-btn"
                aria-label={'Move angle ' + (i + 2) + ' earlier'}
                onClick={() => {
                  const next = [...angles]
                  next.splice(i, 1)
                  next.splice(i - 1, 0, a)
                  change(next)
                }}
              >
                <ChevronLeft />
              </button>
            )}
          </div>
        ))}
      </div>
      <label className="btn outline small mt-2 relative">
        {busy ? <Spinner /> : <Rotate3D size={16} />} Add angles
        <input
          className="absolute inset-0 w-full opacity-0 cursor-pointer"
          type="file"
          accept="image/*"
          multiple
          disabled={busy || angles.length >= 11}
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? [])
            e.currentTarget.value = ''
            void run(async () => {
              if (angles.length + files.length > 11) throw Error('Choose up to 11 extra angles.')
              processing(true)
              try {
                const next = [...angles]
                for (const file of files) next.push(await compressPhoto(file))
                change(next)
              } finally {
                processing(false)
              }
            })
          }}
        />
      </label>
      <ErrorNotice error={error} />
    </details>
  )
}

export function EnlargePhoto({
  item,
  src = item.photo,
  children,
}: {
  item: Listing
  src?: string
  children: ReactNode
}) {
  const [expanded, setExpanded] = useState(false)
  if (!src || item.sealed) return <>{children}</>
  return (
    <>
      <button
        type="button"
        className="enlarge-photo"
        aria-label={'Enlarge photo of ' + item.name}
        aria-haspopup="dialog"
        onClick={() => setExpanded(true)}
      >
        {children}
      </button>
      {expanded &&
        createPortal(
          <Modal title={item.name} wide onClose={() => setExpanded(false)}>
            <Picture className="w-full max-h-[72dvh] object-contain" src={src} alt={item.name} />
          </Modal>,
          document.body,
        )}
    </>
  )
}

export function ItemSpin({ item, small = false }: { item: Listing; small?: boolean }) {
  const frames = [item.photo, ...(item.angles ?? [])]
  const [index, set] = useState(0)
  const start = useRef<{ x: number; index: number }>(null)
  const position = index % frames.length
  const move = (n: number) => set(((n % frames.length) + frames.length) % frames.length)
  const style = small ? 'swap-photo' : 'detail-photo'
  if (frames.length === 1)
    return (
      <EnlargePhoto item={item}>
        <Picture className={style} src={item.photo} alt={item.name} />
      </EnlargePhoto>
    )
  return (
    <section className="item-spin" aria-label={'Rotate ' + item.name}>
      <div
        className={'spin-stage ' + style}
        onPointerDown={(e) => {
          if (!e.isPrimary) return
          start.current = { x: e.clientX, index: position }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!start.current || !e.isPrimary) return
          move(
            start.current.index +
              Math.round(
                (start.current.x - e.clientX) /
                  Math.min(65, e.currentTarget.clientWidth / frames.length),
              ),
          )
        }}
        onLostPointerCapture={() => (start.current = null)}
        onDragStart={(e) => e.preventDefault()}
      >
        {frames.map((src, i) => (
          <div key={i} aria-hidden={i !== position}>
            <Picture src={src} alt={item.name} />
          </div>
        ))}
      </div>
      <div className="angle-controls">
        <button aria-label="Previous angle" onClick={() => move(position - 1)}>
          <ChevronLeft size={19} />
        </button>
        <span aria-live="polite">
          {position + 1} / {frames.length}
        </span>
        <button aria-label="Next angle" onClick={() => move(position + 1)}>
          <ChevronRight size={19} />
        </button>
        <EnlargePhoto item={item} src={frames[position]}>
          <Maximize2 size={16} />
        </EnlargePhoto>
      </div>
      {!small && <p className="mt-1 text-center muted text-xs">Drag to rotate</p>}
    </section>
  )
}
