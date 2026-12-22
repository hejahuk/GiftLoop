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
  Maximize,
  Minimize,
} from 'lucide-react'
import { colors, type Stand, type Quality } from './model'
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
}

export function Village({
  api,
  room,
  quality,
  offset,
  start,
  select,
  choose,
  visitRef,
  failed,
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [inspect, setInspect] = useState('')
  const [large, setLarge] = useState(false)
  useEffect(() => {
    if (start) {
      setLarge(false)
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
  const signature = room.people.map((p) => p.id + !!p.gift).join() + '/' + JSON.stringify(room.from)
  function changeMap(value: boolean) {
    sim.map = value
    setMap(value)
    sim.focus = -1
  }
  function open(p: Stand) {
    select(p)
    setInspect(p.id)
    setHint(false)
    changeMap(false)
  }
  function walkTo(p: Stand) {
    open(p)
    sim.walker.go(front(p))
  }
  useEffect(() => {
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
      attempts = 0
    async function post() {
      if (!pending || !alive || sending) return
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
        if (alive && pending) timer = window.setTimeout(post, attempts ? 1500 : 160)
      }
    }
    const stop = api.steps(room.stream, (s) => sim.walker.receive(s))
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
  }, [api, room.stream, sim])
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
  }, [signature, quality, room.theme, sim])
  useEffect(() => {
    const root = host.current!
    const stop = () => sim.walker.stop()
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setInspect('')
        setLarge(false)
        stop()
        return
      }
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open]') ||
        (e.target as Element)?.closest('input,textarea,select,[contenteditable]')
      )
        return
      if (
        root.getBoundingClientRect().bottom < 30 ||
        root.getBoundingClientRect().top > innerHeight - 30
      )
        return
      const k = e.key.toLowerCase()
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
    <div ref={host} className={'theatre village' + (large ? ' expanded' : '')} data-ready={ready}>
      <canvas
        key={quality}
        aria-label="Walk through the village. Use arrows or WASD, tap a path to walk or drag to rotate."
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
          Opening village…
        </span>
      )}
      {room.people.map((p) => {
        const color = colors[p.plot ?? 0]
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
              className="map-stand"
              hidden
              onClick={() => walkTo(p)}
              style={{ borderColor: color }}
              aria-label={'Walk to ' + p.name}
            >
              {p.name}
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
          aria-label={large ? 'Exit full view' : 'Expand village'}
          onClick={() => setLarge(!large)}
        >
          {large ? <Minimize size={17} /> : <Maximize size={17} />}
        </button>
      </div>
      <button className="minimap" aria-label="Village overview" onClick={() => changeMap(!map)}>
        {room.people.map((p) => (
          <span
            key={p.id}
            data-name={p.name}
            className={'mini-pin' + (p.id === room.me ? ' mine' : '')}
            style={{ background: colors[p.plot ?? 0] }}
          />
        ))}
      </button>
      <button
        className="joystick"
        aria-label="Move around the village"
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
      </div>
      {hint && ready && !selected && (
        <button className="walk-hint" onClick={() => setHint(false)}>
          Tap a path or use WASD to walk · Drag to turn <X size={14} />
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
              <Gift color={colors[selected.plot ?? 0]} />
            )}
            <span>
              <small>
                {selected.name} · {selected.online === false ? 'Away' : 'In the village'}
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
    </div>
  )
}
