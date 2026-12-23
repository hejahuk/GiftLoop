import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Check, ChevronLeft, Copy, Radio, X } from 'lucide-react'
import { ErrorNotice, Spinner } from '../components/Common'
import { useApp } from '../state'
import { useRoom } from './connection'
import { World } from './World'
import { Projector } from './Presentation'
import { Offering, Reservation, SharePhoto } from './Offer'
import { ScreenSetup } from './ScreenSetup'
import { Transfer } from './Transfer'
import type { Plaza, Room, Action } from './room'
import type { Stand } from './model'

function Invite({ room }: { room: Room }) {
  const [copied, setCopied] = useState('')
  const url = new URL(
    '#live/' + room.code,
    '__TAURI_INTERNALS__' in window ? 'https://giftloop-swap.tiledrook8.chatgpt.site/' : location.href,
  ).href
  return (
    <div className="invite">
      <QRCodeSVG value={url} size={112} level="M" marginSize={2} title={'Join ' + room.title} />
      <div>
        <small>{room.listed ? 'Public room' : 'Invite only'}</small>
        <strong>{room.code}</strong>
        <button
          className="back-link"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url)
              setCopied('Copied')
              setTimeout(() => setCopied(''), 2500)
            } catch {
              setCopied(url)
            }
          }}
        >
          {copied === 'Copied' ? <Check size={16} /> : <Copy size={16} />}
          {copied === 'Copied' ? 'Copied' : 'Copy invite link'}
        </button>
        {copied === url && (
          <input aria-label="Invite link" readOnly value={url} onFocus={(e) => e.target.select()} />
        )}
      </div>
    </div>
  )
}

function History({ room }: { room: Room }) {
  return (
    <div className="rounds">
      {room.history.map((round, i) => (
        <details key={round.time} open={i === 0 && !!room.start}>
          <summary>
            {i === 0 && room.start ? 'Exchange results' : 'Past round'} ·{' '}
            {new Date(round.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </summary>
          {round.results.map((row) => (
            <p key={row.name}>
              <b>{row.name}</b> receives <b>{row.gift}</b> from {row.giver}.
            </p>
          ))}
          <small>On-screen results only. No handover recorded.</small>
        </details>
      ))}
    </div>
  )
}

export function Session({ api, code }: { api: Plaza; code: string }) {
  const { go, me, data, playTown } = useApp()
  const [sharePhoto, setShare] = useState(false)
  const { room: state, busy, error, offset, send, warning, loading } = useRoom(api, code)
  const room = state && {
    ...state,
    people: state.people.map((p) => {
      const item =
        p.listing && data.listings.find((i) => i.id === p.listing && i.revision === p.version)
      return item ? { ...p, photo: item.photo, gift: item.name } : p
    }),
  }
  const [name, setName] = useState(data.guest ? '' : me.name.slice(0, 24))
  const [done, setDone] = useState(false)
  const start = room?.start
  useEffect(() => {
    if (start && start + 3000 > Date.now() + offset)
      document.querySelector('.transfer')?.scrollIntoView({ block: 'start' })
  }, [start])
  useEffect(() => {
    setDone(false)
    if (!start) return
    const timer = setTimeout(() => setDone(true), start + 3100 - Date.now() - offset)
    return () => clearTimeout(timer)
  }, [start, offset])
  const back = (
    <button className="back-link" onClick={() => go('live')}>
      <ChevronLeft size={17} />
      Live rooms
    </button>
  )
  if (!room)
    return (
      <>
        {back}
        {loading ? (
          <div role="status" className="loading">
            <Spinner />
            Opening room…
          </div>
        ) : (
          <form
            className="live-panel join-invite"
            onSubmit={(e) => {
              e.preventDefault()
              void send('join', { name, sharePhoto })
            }}
          >
            <div className="eyebrow">Room {code}</div>
            <h1>Join the exchange</h1>
            <ErrorNotice error={error || warning} />
            <label>
              Your display name
              <input
                required
                maxLength={24}
                autoComplete="nickname"
                placeholder="Nickname"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <SharePhoto enabled={sharePhoto} change={setShare} />
            <p>
              People in this room can see your nickname, gift and picks. Keep personal details private.
            </p>
            <button className="btn" disabled={busy || !name.trim()}>
              Join room
            </button>
          </form>
        )}
      </>
    )
  const host = room.host === room.me
  const self = room.people.find((p) => p.id === room.me)!
  const offers = room.people.filter((p) => p.id !== self.id && p.gift)
  const matched = room.people.filter((p) => room.from[p.id])
  const waiting = matched.filter((p) => !p.ready || !p.online)
  const incoming = room.people.find((p) => p.id === room.from[room.me])
  const out = room.people.find((p) => room.from[p.id] === room.me)
  const open = !room.start
  function toggle(p: Stand) {
    const id = p.id
    if (!busy && self.gift)
      void send('pick', {
        wants: self.wants.includes(id) ? self.wants.filter((x) => x !== id) : [...self.wants, id],
      })
  }
  function confirm(action: Action, question: string, body = {}) {
    if (window.confirm(question)) void send(action, body)
  }
  return (
    <Projector>
      {back}
      <div className="room-header">
        <div>
          <div className="eyebrow">
            <Radio size={17} />
            {host ? 'Hosting' : 'Live room'} · {room.people.length}/{room.capacity} people
          </div>
          <h1>{room.title}</h1>
        </div>
        <span>
          Ends {new Date(room.expires).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>
      <ErrorNotice error={error || warning} />
      <div className={'live-layout session' + (!open ? ' transferring' : '')}>
        <div className="stage-area">
          <Transfer room={room} offset={offset} />
          <World
            network={room}
            village={{ room, api, playTown, invite: host && open ? <Invite room={room} /> : null }}
            start={room.start ?? undefined}
            offset={offset}
            me={room.me}
            theme={room.theme}
            choose={open && self.gift ? toggle : undefined}
          />
          <details className="how">
            <summary>How are gifts matched?</summary>
            <p>
              Pick up to three gifts in order. Each swap connects 2 to 8 people. You give one gift and
              receive one of your picks. With up to eight offers, GiftLoop maximizes participation. With
              more offers, it selects longer loops first and favors higher picks for ties. Several
              groups can swap at the same time.
            </p>
          </details>
        </div>
        <div className="lobby-side">
          {host && open && <Invite room={room} />}
          {open && (
            <ScreenSetup room={room} busy={busy} save={(points) => void send('align', { points })} />
          )}
          {open && (
            <section className="live-panel">
              <Offering
                key={JSON.stringify([
                  self.gift,
                  self.listing,
                  self.version,
                  self.description,
                  self.image,
                  self.category,
                  self.condition,
                  self.brand,
                ])}
                self={self}
                busy={busy}
                save={(args) => send('offer', args)}
              />
              {self.gift && (
                <>
                  <h2>Pick your favorites</h2>
                  <p className="text-sm">
                    {offers.length
                      ? 'Choose up to three in order. Tap again to remove. Changes reset everyone’s confirmations.'
                      : 'Other gifts will appear here as people add them.'}
                  </p>
                  <div className="picks">
                    {offers.map((p) => {
                      const rank = self.wants.indexOf(p.id) + 1
                      return (
                        <button
                          key={p.id}
                          className="room-row"
                          disabled={busy || (!rank && self.wants.length >= 3)}
                          aria-pressed={!!rank}
                          onClick={() => toggle(p)}
                        >
                          {p.photo && <img src={p.photo} alt="" />}
                          <span>
                            <b>{p.gift}</b>
                            <small>
                              {[p.name, p.category, p.condition].filter(Boolean).join(' · ')}
                            </small>
                          </span>
                          <i>{rank || '+'}</i>
                        </button>
                      )
                    })}
                  </div>
                  {incoming && out ? (
                    <div className="proposal">
                      <p>
                        You give <b>{self.gift}</b> to {out.name} and get <b>{incoming.gift}</b> from{' '}
                        {incoming.name}.
                      </p>
                      <button
                        className={'btn ' + (self.ready ? 'outline' : '')}
                        disabled={busy}
                        onClick={() => send('ready', { ready: !self.ready })}
                      >
                        {self.ready ? 'Undo confirmation' : 'Confirm swap'}
                      </button>
                    </div>
                  ) : (
                    offers.length > 0 && (
                      <p role="status" className="text-sm">
                        No loop for you yet. Your picks update the room automatically.
                      </p>
                    )
                  )}
                </>
              )}
              {host && (
                <>
                  <p className="text-sm" role="status">
                    {matched.length
                      ? matched.length -
                        waiting.length +
                        ' of ' +
                        matched.length +
                        ' matched players online and confirmed. Others will watch.'
                      : 'Waiting for a match. You can also host without adding a gift.'}
                  </p>
                  <button
                    className="btn"
                    disabled={busy || !!waiting.length || !matched.length}
                    onClick={() => send('start')}
                  >
                    Start exchange
                  </button>
                </>
              )}
            </section>
          )}
          {!open && done && (
            <Reservation
              room={room}
              busy={busy}
              agree={(agree) => void send('arrange', { agree, round: room.start })}
            />
          )}
          {((!open && done) || open) && room.history.length > 0 && (
            <section className="live-panel">
              <History room={room} />
            </section>
          )}
          <section className="live-panel">
            <h2>Participants</h2>
            <div className="participant-list">
              {room.people.map((p) => (
                <div className="room-row" key={p.id}>
                  <span>
                    <b>
                      {p.name}
                      {p.id === room.host ? ' · Host' : ''}
                      {p.id === self.id ? ' (you)' : ''}
                    </b>
                    <small>{p.gift || 'No gift yet'}</small>
                  </span>
                  <small>
                    {!p.online
                      ? 'Away'
                      : p.ready
                        ? 'Confirmed'
                        : room.from[p.id]
                          ? 'Reviewing'
                          : p.gift
                            ? 'Unmatched'
                            : 'Watching'}
                  </small>
                  {host && p !== self && open && (
                    <button
                      className="icon-btn"
                      aria-label={'Remove ' + p.name}
                      disabled={busy}
                      onClick={() =>
                        confirm('kick', 'Remove ' + p.name + ' from this room?', { seat: p.id })
                      }
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {host && (open || done) && (
              <>
                {open && (
                  <button
                    className="btn small outline"
                    disabled={busy}
                    onClick={() =>
                      confirm(
                        'visibility',
                        room.listed
                          ? 'Require an invitation to join?'
                          : 'List this room publicly so anyone can join?',
                        { listed: !room.listed },
                      )
                    }
                  >
                    {room.listed ? 'Make invite only' : 'Make public'}
                  </button>
                )}
                <button
                  className="btn small outline"
                  disabled={busy}
                  onClick={() =>
                    confirm(
                      'reset',
                      'Clear all offers and picks? Previous results will remain until the room closes.',
                    )
                  }
                >
                  New round
                </button>
                <button
                  className="back-link red"
                  disabled={busy}
                  onClick={() =>
                    confirm('close', 'Close this room for everyone and delete its results?')
                  }
                >
                  Close room
                </button>
              </>
            )}
            <button
              className="back-link"
              disabled={busy || (!open && !done)}
              onClick={() => confirm('leave', 'Leave this room and remove your gift?')}
            >
              Leave room
            </button>
          </section>
        </div>
      </div>
    </Projector>
  )
}
