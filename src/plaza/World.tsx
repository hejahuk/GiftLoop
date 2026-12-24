import { lazy, useState, useEffect, useRef } from 'react'
import {
  RotateCcw,
  RotateCw,
  Minus,
  Plus,
  Scan,
  Play,
  Box,
  List,
  Gift,
  Check,
  ArrowRight,
} from 'lucide-react'
import { colors, plotColor, type Quality, type Network, type Theme, type Stand } from './model'
import type { Controls, Playback } from './scene'
import './world.css'
import type { Plaza, Room } from './room'
import { Specs } from './Offer'

const Village = lazy(() => import('./Village'))

type Props = {
  village?: { api: Plaza; room: Room; playTown: boolean; invite: React.ReactNode }
  network: Network
  theme?: Theme
  start?: number
  offset?: number
  me?: string
  choose?: (who: Stand) => void
}
export function World({ village, network, theme = 'plaza', start, offset = 0, me, choose }: Props) {
  const { people, from } = network
  const [flat, setFlat] = useState(!!village && !village.playTown)
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const roster = query
    ? people.filter(
        (p) =>
          (p.name + ' ' + p.gift).toLowerCase().includes(query) || String((p.plot ?? -1) + 1) === query,
      )
    : people
  const [failure, setFailure] = useState(false)
  const [quality, setQuality] = useState<Quality>(() => (window.innerWidth < 700 ? 'Medium' : 'High'))
  const [selected, setSelected] = useState('')
  const [playing, setPlaying] = useState(false)
  const [arrived, setArrived] = useState(false)
  const [replay, setReplay] = useState<number>()
  const startAt = start ?? replay
  const current = people.find((p) => p.id === selected) ?? people.find((p) => p.id === me) ?? people[0]
  const target = people.find((p) => from[p.id] === current?.id)
  const incoming = people.find((p) => p.id === from[current?.id])
  const villageVisit = useRef<((p: Stand) => void) | undefined>(undefined)
  const api = useRef<Controls | undefined>(undefined)
  const surface = useRef<HTMLDivElement>(null)
  const state = useRef<Playback>({ selected: -1, reduced: false, offset: 0 })
  const [ready, setReady] = useState(false)
  const geometry = JSON.stringify([people.map((p) => [p.id, !!p.gift]), from])
  const view = flat || failure
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      state.current.reduced = query.matches
    }
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    state.current.selected = people.findIndex((p) => p.id === current?.id)
    state.current.start = startAt
    state.current.offset = offset
  }, [people, current, startAt, offset])
  useEffect(() => {
    setArrived(false)
    setPlaying(false)
    if (startAt === undefined) return
    const time = startAt - Date.now() - offset
    const a = setTimeout(() => setPlaying(true), time)
    const b = setTimeout(() => {
      setArrived(true)
      setPlaying(false)
    }, time + 3000)
    return () => {
      clearTimeout(a)
      clearTimeout(b)
    }
  }, [startAt, offset])
  useEffect(() => {
    setReplay(undefined)
    if (view || village) return
    const host = surface.current!
    const canvas = host.querySelector('canvas')!
    let disposed = false
    const failed = () => {
      if (!disposed) setFailure(true)
    }
    canvas.addEventListener('webglcontextlost', failed)
    setReady(false)
    void import('./scene')
      .then(({ makeWorld }) => {
        if (disposed) return
        if (
          !window.WebGL2RenderingContext ||
          !canvas.getContext('webgl2', { alpha: true, antialias: quality !== 'Low' })
        ) {
          failed()
          return
        }
        api.current = makeWorld(
          canvas,
          Array.from(host.querySelectorAll<HTMLButtonElement>('.stand-name')),
          network,
          theme,
          quality,
          state.current,
        )
        setReady(true)
      })
      .catch(failed)
    return () => {
      disposed = true
      canvas.removeEventListener('webglcontextlost', failed)
      api.current?.dispose()
      api.current = undefined
    }
  }, [geometry, theme, quality, view])
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const touchDistance = () => {
    const a = [...pointers.current.values()]
    return a.length !== 2 ? 0 : Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y)
  }
  function visit(person: Stand) {
    setSelected(person.id)
    villageVisit.current?.(person)
    setSearch('')
    api.current?.focus(people.indexOf(person))
  }
  const actions = [
    ['Rotate left', RotateCcw, () => api.current?.move(-0.53, 1)],
    ['Rotate right', RotateCw, () => api.current?.move(0.53, 1)],
    ['Zoom out', Minus, () => api.current?.move(0, 0.8)],
    ['Zoom in', Plus, () => api.current?.move(0, 1.25)],
    ['Show all stands', Scan, () => api.current?.reset()],
  ] as const
  const count = Object.keys(from).length
  const qualitySelect = (
    <select
      aria-label="Graphics quality"
      value={quality}
      onChange={(e) => setQuality(e.target.value as Quality)}
    >
      {['Low', 'Medium', 'High'].map((q) => (
        <option key={q}>{q}</option>
      ))}
    </select>
  )
  const stands = (
    <>
      {village && (people.length > 8 || search) && (
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Find a person or gift"
          aria-label="Find a person or gift"
        />
      )}
      {roster.length === 0 && <p role="status">No matching people or gifts.</p>}
      <div
        className={'stand-list' + (view || village ? ' simple' : '')}
        aria-label={village ? 'People and gifts' : 'Gift stands'}
      >
        {roster.map((p, i) => {
          const to = people.find((q) => from[q.id] === p.id)
          return (
            <button key={p.id} onClick={() => visit(p)} aria-pressed={p === current}>
              {village && !view && <strong className="stall-number">#{(p.plot ?? 0) + 1}</strong>}
              {p.photo ? (
                <img src={p.photo} alt="" />
              ) : (
                <Gift size={19} color={plotColor(p.plot ?? i)} />
              )}
              <span>
                <b>
                  {p.name}
                  {p.id === me ? ' (you)' : ''}
                </b>
                {(view || village) && <small>{p.gift || 'No offer'}</small>}
              </span>
              {(view || village) && (
                <em>
                  {to ? (
                    <>
                      <ArrowRight size={15} />
                      {to.name}
                    </>
                  ) : p.gift ? (
                    'Unmatched'
                  ) : (
                    'Waiting'
                  )}
                </em>
              )}
            </button>
          )
        })}
      </div>
    </>
  )
  return (
    <section className="world" aria-label="Exchange network">
      <div className="view-options">
        {village ? (
          <button
            className="btn play-town"
            onClick={() => {
              setFailure(false)
              setFlat(false)
            }}
          >
            <Play size={17} fill="currentColor" /> Play
          </button>
        ) : (
          <div className="segmented">
            <button
              aria-pressed={!view}
              onClick={() => {
                setFlat(false)
                setFailure(false)
              }}
            >
              <Box size={16} />
              3D view
            </button>
            <button aria-pressed={view} onClick={() => setFlat(true)}>
              <List size={17} />
              Simple
            </button>
          </div>
        )}
        {!village && !view && qualitySelect}
      </div>
      {failure && <p role="status">3D is unavailable here. All gifts are listed below.</p>}
      {!view && village && (
        <Village
          {...village}
          quality={quality}
          offset={offset}
          start={startAt}
          select={(p) => setSelected(p.id)}
          choose={choose}
          visitRef={villageVisit}
          failed={() => setFailure(true)}
          exit={() => {
            setFlat(true)
            setSearch('')
          }}
        >
          <label>Graphics quality {qualitySelect}</label>
          {stands}
        </Village>
      )}
      {!view && !village && (
        <div className={'theatre ' + theme} ref={surface} data-ready={ready}>
          {!ready && <span role="status">Opening plaza…</span>}
          <canvas
            key={quality}
            aria-label="3D plaza. Drag to rotate or use the controls."
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
            }}
            onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
            onPointerMove={(e) => {
              const previous = pointers.current.get(e.pointerId)
              if (!previous) return
              const d = touchDistance()
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
              api.current?.move(d ? 0 : (previous.x - e.clientX) * 0.009, d ? touchDistance() / d : 1)
            }}
          />
          {people.map((p, i) => (
            <button
              key={p.id}
              style={{ borderColor: colors[i] }}
              className="stand-name"
              aria-label={'Visit ' + p.name}
              aria-pressed={current === p}
              onClick={() => visit(p)}
            >
              {p.avatar ? <img src={p.avatar} alt="" /> : <i style={{ background: colors[i] }} />}
              <span>{p.name}</span>
              {p.ready && <Check size={14} />}
            </button>
          ))}
          <div className="lens">
            {actions.map(([name, Icon, click]) => (
              <button key={name} aria-label={name} title={name} onClick={click}>
                <Icon size={17} />
              </button>
            ))}
          </div>
        </div>
      )}
      {(!village || view) && stands}
      {current && (
        <div className="stand-details">
          {current.photo && <img src={current.photo} alt={current.gift} />}
          <div>
            <h3>
              {current.name}
              {current.gift ? ' · ' + current.gift : ''}
            </h3>
            <Specs gift={current} />
            {incoming && target ? (
              <p>
                {arrived ? 'Sent' : 'Gives'} to <b>{target.name}</b> · {arrived ? 'Received' : 'Gets'}{' '}
                <b>{incoming.gift}</b> from {incoming.name}
              </p>
            ) : (
              <p>{current.gift ? 'No loop yet' : 'Waiting for a gift'}</p>
            )}
            <small>
              Wants{' '}
              {current.wants
                .map((id) => people.find((p) => p.id === id)?.gift)
                .filter(Boolean)
                .join(' or ') || 'to choose a gift'}
            </small>
          </div>
          {choose && current.id !== me && current.gift && (
            <button className="btn small outline" onClick={() => choose(current)}>
              {me && people.find((p) => p.id === me)?.wants.includes(current.id)
                ? 'Remove pick'
                : 'Choose gift'}
            </button>
          )}
        </div>
      )}
      <div className="network-footer">
        <strong aria-live="polite">
          {playing
            ? 'Gifts in flight'
            : arrived
              ? 'Gifts delivered on screen'
              : count
                ? count + ' of ' + people.length + ' matched'
                : 'Waiting for a loop'}
        </strong>
        {start === undefined && count > 0 && (
          <button
            disabled={playing}
            onClick={() => {
              api.current?.reset()
              setReplay(Date.now() + offset + 120)
            }}
            className="btn small"
          >
            <Gift size={15} />
            {arrived ? 'Replay' : 'Preview transfer'}
          </button>
        )}
      </div>
    </section>
  )
}
