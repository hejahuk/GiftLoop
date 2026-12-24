import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import {
  Footprints,
  Gift,
  Map as MapIcon,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  X,
  Users,
} from 'lucide-react'
import { plotColor, type Stand, type Quality } from './model'
import type { Room, Plaza } from './room'
import type { VillageState, makeVillage } from './villageScene'
import { Walker, front, type Pose } from './walk'
import { Specs } from './Offer'
import './village.css'
type Props = {
  api: Plaza
  room: Room
  quality: Quality
  offset: number
  start?: number
  select: (p: Stand) => void
  choose?: (p: Stand) => void
  visitRef: MutableRefObject<((p: Stand) => void) | undefined>
  failed: () => void
  exit: () => void
  invite: React.ReactNode
  children: React.ReactNode
}

export default function Village({
  api,
  room,
  quality,
  offset,
  start,
  select,
  choose,
  visitRef,
  failed,
  exit,
  invite,
  children,
}: Props) {
  const host = useRef<HTMLDialogElement>(null)
  const [ready, setReady] = useState(false)
  const [inspect, setInspect] = useState('')
  const [directory, setDirectory] = useState(false)
  const crowded = room.people.length > 8
  useEffect(() => {
    const dialog = host.current!
    dialog.showModal()
    dialog.querySelector('canvas')?.focus()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    if (start) {
      setDirectory(false)
      setInspect('')
      setHint(false)
    }
  }, [start])
  const [map, setMap] = useState(false)
  const [movementError, setError] = useState(false)
  const [hint, setHint] = useState(true)
  useEffect(() => {
    const t = window.setTimeout(() => setHint(false), 4500)
    return () => clearTimeout(t)
  }, [])
  const self = room.people.find((p) => p.id === room.me)!
  const selected = room.people.find((p) => p.id === inspect)
  const [sim] = useState<VillageState>(() => ({
    walker: new Walker(self),
    self: room.me,
    offset,
    start,
    reduced: false,
    selected: 0,
    yaw: 0,
    zoom: 1,
    map: false,
    focus: -1,
    report: () => {},
    inspect: () => {},
  }))
  const renderer = useRef<ReturnType<typeof makeVillage> | undefined>(undefined)

  function changeMap(value: boolean) {
    setDirectory(false)
    setHint(false)
    if (value) setInspect('')
    sim.map = value
    setMap(value)
    sim.focus = -1
  }
  function open(p: Stand) {
    select(p)
    setDirectory(false)
    setInspect(p.id)
    setHint(false)
    changeMap(false)
  }
  function walkTo(p: Stand) {
    open(p)
    sim.walker.go(front(p))
  }
  useEffect(() => {
    renderer.current?.update(room)
    sim.inspect = (i) => open(room.people[i])
    sim.offset = offset
    sim.start = start
    visitRef.current = walkTo
    for (const p of room.people) if (p.step) sim.walker.receive(p.step)
    return () => {
      visitRef.current = undefined
    }
  })
  useEffect(() => {
    let alive = true,
      pending: Pose | undefined,
      sending = false,
      timer = 0,
      attempts = 0,
      next = 0
    async function post() {
      if (!pending || !alive || sending) return
      window.clearTimeout(timer)
      const delay = next - performance.now()
      if (delay > 0) {
        timer = window.setTimeout(post, delay)
        return
      }
      next = performance.now() + (crowded ? 500 : 155)
      const { x, z, heading } = pending
      sending = true
      pending = undefined
      try {
        const wrote = await api.walk(room.stream, x, z, heading)
        if (!wrote) pending ??= { x, z, heading }
        else {
          setError(false)
          attempts = 0
        }
      } catch {
        if (!alive) return
        setError(true)
        if (++attempts < 4) pending ??= { x, z, heading }
      } finally {
        sending = false
        if (attempts) next = performance.now() + 1500
        if (alive && pending) void post()
      }
    }
    const stop = api.steps(room.stream, (s) => sim.walker.receive(s), crowded)
    sim.report = (pose) => {
      pending = pose
      void post()
    }
    const resume = () => {
      pending = { ...sim.walker.pose }
      void post()
    }
    window.addEventListener('online', resume)
    return () => {
      stop()
      alive = false
      window.clearTimeout(timer)
      window.removeEventListener('online', resume)
    }
  }, [api, room.stream, sim, crowded])
  useEffect(() => {
    let disposed = false
    const canvas = host.current!.querySelector('canvas')!
    const lost = () => {
      if (!disposed) failed()
    }
    canvas.addEventListener('webglcontextlost', lost)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      sim.reduced = motion.matches
    }
    update()
    motion.addEventListener('change', update)
    setReady(false)
    void import('./villageScene')
      .then(({ makeVillage }) => {
        if (disposed) return
        if (!window.WebGL2RenderingContext) {
          lost()
          return
        }
        renderer.current = makeVillage(canvas, room, room.theme, quality, sim)
        setReady(true)
      })
      .catch(lost)
    return () => {
      disposed = true
      motion.removeEventListener('change', update)
      canvas.removeEventListener('webglcontextlost', lost)
      renderer.current?.dispose()
      renderer.current = undefined
    }
  }, [quality, room.theme, sim])
  useEffect(() => {
    const root = host.current!
    const stop = () => sim.walker.stop()
    function key(e: KeyboardEvent) {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        root.querySelector('.town-directory') ||
        (e.target as Element)?.closest('input,textarea,select,[contenteditable]')
      )
        return
      if (
        root.getBoundingClientRect().bottom < 30 ||
        root.getBoundingClientRect().top > innerHeight - 30
      )
        return
      const k = e.key.toLowerCase()
      if (k === 'shift') {
        sim.walker.keys.add(k)
        return
      }
      if (!['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) return
      e.preventDefault()
      sim.walker.keys.add(k)
      setHint(false)
      setInspect('')
    }
    const up = (e: KeyboardEvent) => sim.walker.keys.delete(e.key.toLowerCase())
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', stop)
    document.addEventListener('visibilitychange', stop)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', stop)
      document.removeEventListener('visibilitychange', stop)
      stop()
    }
  }, [sim])
  const touch = useRef<{ x: number; y: number; origin: number; id: number; moved: boolean } | null>(
    null,
  )
  function steer(e: React.PointerEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const dx = e.clientX - rect.left - rect.width / 2,
      dz = e.clientY - rect.top - rect.height / 2
    const scale = Math.max(24, Math.hypot(dx, dz))
    sim.walker.pad = { x: dx / scale, z: dz / scale }
    e.currentTarget.style.setProperty(
      '--thumb',
      'translate(' + (dx / scale) * 24 + 'px,' + (dz / scale) * 24 + 'px)',
    )
  }
  return (
    <dialog
      ref={host}
      className={'theatre village' + (room.people.length > 12 ? ' crowded' : '')}
      aria-label={room.title + ' town'}
      data-ready={ready}
      onCancel={(e) => {
        e.preventDefault()
        if (directory) setDirectory(false)
        else if (selected) setInspect('')
        else exit()
      }}
    >
      <canvas
        key={quality}
        aria-label="Move with arrows or WASD. Hold Shift to walk slowly. Tap a path or drag to rotate."
        tabIndex={0}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          touch.current = { x: e.clientX, y: e.clientY, origin: sim.yaw, id: e.pointerId, moved: false }
        }}
        onPointerMove={(e) => {
          const s = touch.current
          if (!s || e.pointerId !== s.id) return
          if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 6) s.moved = true
          if (s.moved) {
            sim.yaw = s.origin + (s.x - e.clientX) * 0.008
            setHint(false)
          }
        }}
        onPointerUp={(e) => {
          const s = touch.current
          if (s && s.id === e.pointerId && !s.moved) {
            setInspect('')
            setHint(false)
            setMap(false)
            renderer.current?.tap(e.clientX, e.clientY)
          }
          touch.current = null
        }}
        onPointerCancel={() => {
          touch.current = null
        }}
      />
      {!ready && (
        <span className="town-opening" role="status">
          Opening town…
        </span>
      )}
      {room.people.map((p) => {
        const color = plotColor(p.plot ?? 0)
        return (
          <div key={p.id}>
            <button
              className="walker-name"
              hidden
              aria-label={'See ' + p.name}
              onClick={() => open(p)}
              style={{ borderColor: color }}
            >
              {p.avatar && <img src={p.avatar} alt="" />}
              <span>
                {p.id === room.me ? 'You' : p.name}
                {p.online === false ? ' · away' : ''}
              </span>
            </button>
            <button
              className="booth-label"
              hidden
              onClick={() => walkTo(p)}
              aria-label={'Inspect ' + p.gift + ' from ' + p.name}
            >
              {p.photo ? <img src={p.photo} alt="" /> : <Gift size={16} color={color} />}
              <span>{p.gift}</span>
            </button>
            <button
              className={'map-stand' + (p.id === room.me ? ' home-plot' : '')}
              title={p.name}
              hidden
              onClick={() => walkTo(p)}
              style={{ borderColor: color }}
              aria-label={'Walk to ' + p.name}
            >
              {(p.plot ?? 0) + 1}
            </button>
          </div>
        )
      })}
      <div className="town-tools">
        <button aria-pressed={map} onClick={() => changeMap(!map)}>
          {map ? <Footprints size={17} /> : <MapIcon size={16} />}
          {map ? 'Walk' : 'Map'}
        </button>
        <button
          aria-expanded={directory}
          aria-label={'People and gifts, ' + room.people.length + ' in room'}
          onClick={() => {
            sim.walker.stop()
            setDirectory(!directory)
            setInspect('')
            setHint(false)
          }}
        >
          <Users size={17} />
          {invite && room.people.length === 1 ? 'Invite' : room.people.length}
        </button>
        <button aria-label="Back to room" onClick={exit}>
          <X size={17} />
          Room
        </button>
      </div>
      {directory && (
        <section className="town-directory" aria-label="People and gifts">
          <header>
            <h2>People &amp; gifts</h2>
            <button className="icon-btn" aria-label="Close people" onClick={() => setDirectory(false)}>
              <X size={18} />
            </button>
          </header>
          {invite && (
            <details open={room.people.length === 1}>
              <summary>Invite friends</summary>
              {invite}
            </details>
          )}
          <p>Select a person to walk to their stall.</p>
          {children}
        </section>
      )}
      <button className="minimap" aria-label="Town overview" onClick={() => changeMap(!map)}>
        {room.people.map((p) => (
          <span
            key={p.id}
            data-name={p.name}
            className={'mini-pin' + (p.id === room.me ? ' mine' : '')}
            style={{ background: plotColor(p.plot ?? 0) }}
          />
        ))}
      </button>
      <button
        className="joystick"
        aria-label="Move around town"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          sim.walker.stop()
          setHint(false)
          setInspect('')
          steer(e)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) steer(e)
        }}
        onLostPointerCapture={(e) => {
          sim.walker.pad = { x: 0, z: 0 }
          e.currentTarget.style.removeProperty('--thumb')
        }}
      >
        <span>
          <Footprints size={20} />
        </span>
      </button>
      <div className="town-lens">
        <button
          aria-label="Turn left"
          onClick={() => {
            sim.yaw -= 0.48
          }}
        >
          <RotateCcw size={17} />
        </button>
        <button
          aria-label="Turn right"
          onClick={() => {
            sim.yaw += 0.48
          }}
        >
          <RotateCw size={17} />
        </button>
        {!map && (
          <>
            <button
              aria-label="Zoom out"
              onClick={() => {
                sim.zoom = Math.max(0.66, sim.zoom * 0.85)
              }}
            >
              <Minus size={17} />
            </button>
            <button
              aria-label="Zoom in"
              onClick={() => {
                sim.zoom = Math.min(1.65, sim.zoom * 1.18)
              }}
            >
              <Plus size={17} />
            </button>
          </>
        )}
      </div>
      {start && (
        <button className="walk-hint" onClick={exit}>
          Back to exchange
        </button>
      )}
      {hint && ready && !selected && !movementError && !start && (
        <button className="walk-hint" onClick={() => setHint(false)}>
          {navigator.maxTouchPoints ? 'Push farther to run' : 'WASD to run · Shift to walk'} · Drag to
          turn <X size={14} />
        </button>
      )}
      {movementError && (
        <div role="status" className="walk-hint">
          Reconnecting movement…
        </div>
      )}
      {selected && (
        <div className="village-inspect">
          <button className="icon-btn" aria-label="Close gift" onClick={() => setInspect('')}>
            <X size={17} />
          </button>
          <div className="room-row">
            {selected.photo ? (
              <img src={selected.photo} alt={selected.gift} />
            ) : (
              <Gift color={plotColor(selected.plot ?? 0)} />
            )}
            <span>
              <small>
                {selected.name} · {selected.online === false ? 'Away' : 'In the room'}
              </small>
              <b>{selected.gift || 'No gift yet'}</b>
            </span>
          </div>
          <Specs gift={selected} />
          {choose && selected.id !== room.me && selected.gift && (
            <button className="btn small" onClick={() => choose(selected)}>
              {self.wants.includes(selected.id) ? 'Remove pick' : 'Choose gift'}
            </button>
          )}
        </div>
      )}
    </dialog>
  )
}
