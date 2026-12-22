import { World } from '../plaza/World'
import { listingNetwork } from '../plaza/model'
import { Handover } from './Handover'
import { BeforeAfter } from '../components/BeforeAfter'
import { useMemo, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Infinity as LoopIcon,
  MessageCircle,
} from 'lucide-react'
import { loopLabel, rank, discover, loopIds, type Loop } from '../data/loops'
import { firstName, type Pair, useApp } from '../state'
import { Empty, ErrorNotice, Modal, Picture, Spinner, useAction } from './Common'
import { RatePartner } from './Rating'
import './loops.css'

function useLoops(local: boolean) {
  const { data } = useApp()
  return useMemo(() => discover(data, { viewer: data.uid, min: 3, max: 8, local }), [data, local])
}

export function LoopEntry({ local }: { local: boolean }) {
  const { open } = useApp()
  const { loops, truncated } = useLoops(local)
  return (
    <button
      className={'loop-entry' + (loops.length ? ' available' : '')}
      onClick={() => open({ kind: 'finder', local })}
    >
      <span className="loop-symbol">
        <LoopIcon size={27} />
      </span>
      <span className="min-w-0">
        <strong>Loop Finder</strong>
        <span className="block text-sm">
          {loops.length
            ? loops.length +
              (truncated ? '+' : '') +
              ' possible circular ' +
              (loops.length === 1 ? 'swap' : 'swaps')
            : truncated
              ? 'Search limit reached'
              : 'How circular swaps work'}
        </span>
      </span>
      {loops.length > 0 && (
        <span className="loop-stack" aria-hidden>
          {loops[0].map(({ item }) => (
            <Picture key={item.id} src={item.photo} alt="" />
          ))}
        </span>
      )}
      <ChevronRight size={19} />
    </button>
  )
}

const nameOf = (loop: Loop, index: number) => (index === 0 ? 'You' : firstName(loop[index].person))

// The arrows follow the items: you → recipient → supplier → you.
function Diagram({ loop, accepted = [] }: { loop: Loop; accepted?: string[] }) {
  if (loop.length !== 3)
    return (
      <div className="large-ring" aria-hidden>
        {[loop[0], ...loop.slice(1).reverse()].map((m) => (
          <div key={m.item.id}>
            <Picture src={m.item.photo} alt="" />
            <strong>{firstName(m.person)}</strong>
            <ArrowRight size={16} />
          </div>
        ))}
      </div>
    )
  return (
    <div className="loop-diagram" aria-hidden>
      <div>
        <svg viewBox="0 0 320 250" fill="none">
          <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path className="route" pathLength="1" d="M212 35 Q265 42 271 131" />
            <path d="M263 122L271 131L278 121" />
            <path className="route" pathLength="1" d="M219 184 Q160 211 101 184" />
            <path d="M106 195L101 184L113 181" />
            <path className="route" pathLength="1" d="M49 131 Q55 42 108 35" />
            <path d="M98 29L108 35L101 45" />
          </g>
        </svg>
        <img className="loop-gift" src="/gift.svg" alt="" />
        {loop.map(({ item, person }, index) => (
          <div className={'loop-node node-' + index} key={item.id}>
            <div>
              <Picture src={item.photo} alt="" />
              {accepted.includes(person.id) && (
                <CircleCheck size={21} fill="var(--green)" color="white" />
              )}
            </div>
            <strong className="truncate">{nameOf(loop, index)}</strong>
            <span className="truncate">{item.category}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function RouteList({ loop, accepted }: { loop: Loop; accepted?: string[] }) {
  return (
    <div className="loop-legs">
      {loop
        .map((_, k) => (loop.length - k) % loop.length)
        .map((i) => {
          const { person, item } = loop[i]
          const ready = accepted?.includes(person.id)
          return (
            <details key={item.id}>
              <summary>
                <span className="min-w-0">
                  <span className="flex gap-1 items-center text-sm muted">
                    <span className="truncate">{nameOf(loop, i)}</span>
                    <ArrowRight size={14} aria-label="gives to" />
                    <span className="truncate">
                      {nameOf(loop, (i + loop.length - 1) % loop.length)}
                    </span>
                  </span>
                  <strong>{item.name}</strong>
                </span>
                {accepted && (
                  <span className={'loop-ready' + (ready ? ' yes' : '')}>
                    {ready ? 'Accepted' : 'Reviewing'}
                  </span>
                )}
                <ChevronRight size={17} />
              </summary>
              <div className="loop-info">
                <Picture src={item.photo} alt={item.name} />
                <div>
                  <strong>{person.name}</strong>
                  {person.location && <p className="muted">{person.location}</p>}
                  <p className="mt-2">{item.condition}</p>
                  <p className="whitespace-pre-line">{item.description}</p>
                </div>
              </div>
            </details>
          )
        })}
    </div>
  )
}

// A listing edit also invalidates an open invitation, even if the three
// categories still match. Users can explicitly review the revised proposal.
function loopKey(loop: Loop) {
  return loop.map(({ item }) => item.id + ':' + (item.revision ?? 1)).join('/')
}

export function LoopFinder({ local }: { local: boolean }) {
  const { go, open, repo, toast, items } = useApp()
  const { busy, run, error, setError } = useAction()
  const { loops, truncated } = useLoops(local)
  // A realtime update must never replace the offer under a user's finger.
  const [selected, setSelected] = useState(() => loops[0] && loopKey(loops[0]))
  const index = loops.findIndex((l) => loopKey(l) === selected)
  const loop = loops[index]
  const [network, setNetwork] = useState(false)
  const active = items.some((i) => i.status === 'active')
  function step(direction: number) {
    setError('')
    setSelected(loopKey(loops[(index + direction + loops.length) % loops.length]))
  }
  return (
    <Modal title="Loop Finder" busy={busy} wide={network}>
      {!loop && (selected || loops.length) ? (
        <Empty
          icon={LoopIcon}
          title="Available loops changed"
          action={
            <button
              className="btn"
              onClick={() => {
                setError('')
                if (loops.length) setSelected(loopKey(loops[0]))
                else open(null)
              }}
            >
              {loops.length ? 'Review a new loop' : 'Back to matches'}
            </button>
          }
        >
          Check the latest listings before sending an invitation.
        </Empty>
      ) : !loop ? (
        <Empty
          icon={LoopIcon}
          title={active ? 'No new loops' + (local ? ' nearby' : '') + ' yet' : 'Start with an item'}
          action={
            <button className="btn" onClick={() => (active ? go('items') : open({ kind: 'listing' }))}>
              {active ? 'My Items' : 'Add item'}
            </button>
          }
        >
          {truncated && 'Large inventory. Try the same city filter. '}In a three-way swap, you give to
          one person and get something from another. Pick wanted categories on your listing so we can
          connect all three.
        </Empty>
      ) : (
        <div className="modal-body stack loop-body">
          <div className="flex items-center justify-between gap-3">
            <h3>{loopLabel(loop.length)}</h3>
            {loops.length > 1 && (
              <div className="flex items-center text-sm">
                <button
                  className="icon-btn"
                  aria-label="Previous loop"
                  disabled={busy}
                  onClick={() => step(-1)}
                >
                  <ChevronLeft size={18} />
                </button>
                <span aria-live="polite">
                  {index + 1} of {loops.length}
                </span>
                <button
                  className="icon-btn"
                  aria-label="Next loop"
                  disabled={busy}
                  onClick={() => step(1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            )}
          </div>
          <button className="btn small outline" onClick={() => setNetwork(!network)}>
            {network ? 'Back to diagram' : 'Explore in 3D'}
          </button>
          {network ? (
            <World network={listingNetwork(loop)} />
          ) : (
            <Diagram loop={loop} key={loopIds(loop).join('/')} />
          )}
          <RouteList loop={loop} key={'legs-' + loopIds(loop).join('/')} />
          <p className="muted text-sm">
            You receive {loop[1].item.name} from {nameOf(loop, 1)} and give {loop[0].item.name} to{' '}
            {nameOf(loop, loop.length - 1)}. Everyone must accept before reservation.
          </p>
          <details className="access">
            <summary>Why this loop?</summary>
            {loop.map((a, i) => {
              const b = loop[(i + 1) % loop.length]
              return (
                <p key={a.item.id}>
                  {a.person.name} receives {b.item.category} · choice {rank(a, b)}
                </p>
              )
            })}
            <p className="muted text-sm">
              Higher choices, nearby handoffs and listings that have waited longer move up the list.
            </p>
          </details>
          <ErrorNotice error={error} />
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const id = await repo.proposeLoop(
                  loopIds(loop),
                  loop.map(({ item }) => item.revision ?? 1),
                )
                open({ kind: 'swap', id })
                toast('Loop invitations sent')
              })
            }
          >
            {busy ? <Spinner /> : <LoopIcon size={21} />}{' '}
            {loop.length === 3 ? 'Accept & invite both' : 'Accept & invite group'}
          </button>
        </div>
      )}
    </Modal>
  )
}

export function LoopRoom({ pair, loop }: { pair: Pair; loop: Loop }) {
  const { open, go, repo, me } = useApp()
  const { busy, run, error } = useAction()
  const { match } = pair
  const accepted = match.accepted.includes(me.id)
  const pending = match.status === 'pending'
  const complete = match.status === 'completed'
  return (
    <Modal
      title={pending ? loopLabel(loop.length) : complete ? 'Loop completed' : 'Loop confirmed'}
      busy={busy}
    >
      <div className="modal-body stack loop-body">
        <div className="flex gap-2 items-center justify-between">
          <strong className="text-[var(--green)]">
            {match.accepted.length} of {loop.length} accepted
          </strong>
          <button className="btn small outline" disabled={busy} onClick={() => go('chats', match.id)}>
            <MessageCircle size={16} />
            {complete ? 'Chat history' : 'Group chat'}
          </button>
        </div>
        <Diagram loop={loop} accepted={match.accepted} />
        <RouteList loop={loop} accepted={match.accepted} />
        {complete ? (
          <>
            <BeforeAfter pair={pair} />
            <RatePartner pair={pair} />
          </>
        ) : (
          <p className="text-sm muted" role="status">
            {pending
              ? 'All participants must accept. Until then, each item stays available for other swaps.'
              : 'All items are reserved. Arrange a time to meet together in a public place.'}
          </p>
        )}
        <ErrorNotice error={error} />
        {pending && (
          <div className="actions">
            <button
              className="btn outline red"
              disabled={busy}
              onClick={() => open({ kind: 'decline', id: match.id })}
            >
              Decline
            </button>
            <button
              className="btn"
              disabled={busy || accepted}
              onClick={() => run(() => repo.accept(match.id, match.revision ?? 1))}
            >
              {busy ? <Spinner /> : <Check size={17} />}
              {accepted ? 'Accepted' : 'Accept loop'}
            </button>
          </div>
        )}
        {match.status === 'confirmed' && <Handover pair={pair} />}
      </div>
    </Modal>
  )
}
