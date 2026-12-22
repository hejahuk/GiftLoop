import { Handover } from '../components/Handover'
import { loopLabel } from '../data/loops'
import { demoTrades, EarlierTrades } from '../components/DemoTrades'
import { BeforeAfter } from '../components/BeforeAfter'
import { ItemSpin } from '../components/ItemSpin'
import { Unwrap } from '../components/Unwrap'
import { BundleView } from '../components/Bundle'
import { useState } from 'react'
import './swap-room.css'
import { LoopEntry, LoopRoom } from '../components/LoopFinder'
import { Score, RatePartner } from '../components/Rating'
import { sameCity } from '../data/matching'
import {
  ArrowRightLeft,
  Check,
  CheckCheck,
  Repeat2,
  ChevronRight,
  MapPin,
  MessageCircle,
  PartyPopper,
} from 'lucide-react'
import {
  Avatar,
  Choice,
  Confirm,
  Empty,
  ErrorNotice,
  Modal,
  Picture,
  Spinner,
  useAction,
} from '../components/Common'
import { firstName, swapNames, requestText, type Pair, useApp } from '../state'

function confirmedLabel(demoUsername?: string | null) {
  return demoUsername ? 'Swap arranged' : 'Swap confirmed'
}

function statusText({ match, partner, mine }: Pair, demoUsername?: string | null) {
  if (match.status === 'completed') return 'Swap completed'
  if (match.disputed) return 'Disputed'
  if (match.status === 'confirmed' && match.receipts?.length)
    return match.receipts.length + ' of ' + match.userIds.length + ' handovers'
  if (match.status === 'confirmed' && match.meeting) return 'Scheduled'
  if (match.status === 'confirmed') return confirmedLabel(demoUsername)
  if (match.userIds.length > 2)
    return match.accepted.length + ' of ' + match.userIds.length + ' accepted'
  if (match.accepted.includes(mine.ownerId)) return 'Waiting for ' + firstName(partner)
  if (match.accepted.includes(partner.id)) return firstName(partner) + ' accepted'
  if (match.requestedBy) return match.requestedBy === partner.id ? 'Swap request' : 'Sent request'
  return 'New match'
}

export function Matches() {
  const { pairs, go, open, detail, me, data } = useApp()
  const [local, setLocal] = useState(false)
  const active = detail === 'confirmed' ? 'confirmed' : 'pending'
  const pending = pairs.filter(
    (p) =>
      p.match.status === 'pending' &&
      (!local ||
        (sameCity(me.location, p.partner.location) &&
          (!p.loop || p.loop.every((m) => sameCity(me.location, m.person.location))))),
  )
  const { earlier, grouped } = demoTrades(pairs, data.demoUsername)
  const confirmed = pairs.filter((p) => p.match.status === 'confirmed' && !grouped.has(p.match.id))
  const visible = active === 'pending' ? pending : confirmed
  return (
    <>
      <div className="heading">
        <h1>Matches</h1>
        {active === 'pending' && (
          <button
            className={'btn small ' + (local ? '' : 'outline')}
            aria-pressed={local}
            onClick={() => setLocal(!local)}
          >
            <MapPin size={16} />
            Same city
          </button>
        )}
      </div>
      <div className="toolbar">
        <Choice
          choices={[
            ['pending', 'Matches', pending.length],
            ['confirmed', data.demoUsername ? 'Arranged' : 'In progress', confirmed.length],
          ]}
          active={active}
          onChange={(v) => go('matches', v === 'confirmed' ? v : '')}
        />
      </div>
      {active === 'pending' && <LoopEntry local={local} />}
      {local && active === 'pending' && !me.location ? (
        <Empty
          title="Add your city"
          icon={MapPin}
          action={
            <button className="btn" onClick={() => open({ kind: 'profile' })}>
              Edit profile
            </button>
          }
        >
          Set a city in your profile to see local matches.
        </Empty>
      ) : local && active === 'pending' && !pending.length ? (
        <Empty
          title="No matches in your city yet"
          icon={MapPin}
          action={
            <button className="btn" onClick={() => setLocal(false)}>
              Show all matches
            </button>
          }
        >
          We’ll show matches here when both profiles list the same city.
        </Empty>
      ) : visible.length === 0 ? (
        <Empty
          title={active === 'pending' ? 'No new matches yet' : 'No swaps in progress'}
          icon={ArrowRightLeft}
          action={
            <button className="btn" onClick={() => go('items')}>
              My Items
            </button>
          }
        >
          {active === 'pending'
            ? 'Automatic matches and requests from Explore will appear here.'
            : 'Once you both accept, your confirmed swaps will appear here.'}
        </Empty>
      ) : (
        <div className="match-grid">
          {visible.map((pair) => (
            <article key={pair.match.id} className="swap-card">
              <button
                className="w-full text-left"
                onClick={() => open({ kind: 'swap', id: pair.match.id })}
              >
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar person={pair.partner} size={36} />
                    <div className="min-w-0">
                      <strong className="block truncate">{swapNames(pair)}</strong>
                      {pair.bundle && pair.match.status === 'confirmed' && (
                        <div className="text-xs muted">{pair.match.itemIds.length}-item bundle</div>
                      )}
                      {pair.loop ? (
                        <div className="text-xs muted">{loopLabel(pair.loop.length)}</div>
                      ) : (
                        pair.partner.location && (
                          <div className="truncate text-xs muted">{pair.partner.location}</div>
                        )
                      )}
                    </div>
                  </div>
                  <span className="tag">{statusText(pair, data.demoUsername)}</span>
                </div>
                {requestText(pair) && (
                  <p className="text-sm mb-4 font-medium text-[var(--green)]">{requestText(pair)}</p>
                )}
                <Exchange pair={pair} />
                <div className="row-link justify-center mt-3 text-[var(--green)]">
                  {pair.loop
                    ? 'View loop'
                    : pair.match.status === 'pending'
                      ? 'Open Swap Room'
                      : 'View details'}{' '}
                  <ChevronRight size={17} />
                </div>
              </button>
              <EarlierTrades trades={earlier.get(pair.match.id)} />
            </article>
          ))}
        </div>
      )}
    </>
  )
}

function Exchange({
  pair,
  full = false,
  busy = false,
}: {
  pair: Pair
  full?: boolean
  busy?: boolean
}) {
  const { open } = useApp()
  const { mine, theirs, match } = pair
  const confirmed = full && match.status === 'confirmed'
  if (pair.bundle) return <BundleView pair={pair} full={full} />
  return (
    <div className="exchange photo-pair">
      {[mine, theirs].map((item, i) => (
        <div key={item.id} className="min-w-0">
          {full &&
            match.status !== 'completed' &&
            (match.accepted.includes(item.ownerId) ? (
              <span className="room-status accepted">
                <Check size={14} /> Accepted
              </span>
            ) : (
              <span className="room-status">Reviewing</span>
            ))}
          <div className="relative">
            {full ? (
              <ItemSpin item={item} small />
            ) : (
              <Picture className="swap-photo" src={item.photo} alt={item.name} />
            )}
            {i === 0 && (
              <span className={confirmed ? 'arrows room-success' : 'arrows'}>
                {confirmed ? <Check size={21} strokeWidth={3} /> : <ArrowRightLeft size={20} />}
              </span>
            )}
          </div>
          <span className="exchange-label">{i === 0 ? 'You give' : 'You get'}</span>
          <h3>{item.name}</h3>
          {full && (
            <>
              <div className="text-sm my-2 muted">{item.condition}</div>
              <p className="text-sm leading-relaxed whitespace-pre-line">{item.description}</p>
              {i === 0 && !item.mystery && match.status === 'pending' && (
                <button
                  className="change-offer"
                  disabled={busy}
                  onClick={() => open({ kind: 'counter', id: match.id })}
                >
                  <Repeat2 size={16} /> Change offer
                </button>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  )
}

export function SwapDetails({ pair }: { pair?: Pair }) {
  const { repo, go, open, me, data } = useApp()
  const { run, busy, error, setError } = useAction()
  const [reviewed, setReviewed] = useState(pair?.match.revision ?? 1)
  if (!pair)
    return (
      <Modal title="Swap unavailable">
        <p className="modal-body">A listing changed or this swap is no longer available.</p>
      </Modal>
    )
  if (pair.match.status === 'pending' && reviewed !== (pair.match.revision ?? 1))
    return (
      <Modal title="Offer changed">
        <div className="modal-body stack">
          <p>Someone updated this swap. Review the items again before accepting.</p>
          <button
            className="btn"
            onClick={() => {
              setError('')
              setReviewed(pair.match.revision ?? 1)
            }}
          >
            Review updated offer
          </button>
        </div>
      </Modal>
    )
  if (pair.loop) return <LoopRoom key={pair.match.id} pair={pair} loop={pair.loop} />
  const { partner, match } = pair
  const accepted = match.accepted.includes(me.id)
  const pending = match.status === 'pending'
  const completed = match.status === 'completed'
  return (
    <Modal
      title={completed ? 'Swap completed' : pending ? 'Swap Room' : confirmedLabel(data.demoUsername)}
      wide
      busy={busy}
    >
      <div className="modal-body stack">
        <div className="flex items-center gap-3">
          <Avatar person={partner} size={46} />
          <div className="min-w-0">
            <h3>{partner.name}</h3>
            <Score person={partner} />
            {partner.location && (
              <p className="flex items-center gap-1 text-sm muted">
                <MapPin size={14} />
                {partner.location}
              </p>
            )}
          </div>
          <button className="btn outline small ml-auto" onClick={() => go('chats', match.id)}>
            <MessageCircle size={17} />
            {completed ? 'Chat history' : 'Message'}
          </button>
        </div>
        {pending && !pair.mine.mystery && !pair.bundle && (
          <button
            className="change-offer self-start"
            onClick={() => open({ kind: 'bundle', target: pair.theirs.id, previous: match.id })}
          >
            <Repeat2 size={16} />
            Build a bundle
          </button>
        )}
        {requestText(pair) && (
          <p className="text-sm font-medium text-[var(--green)]">{requestText(pair)}</p>
        )}
        {pair.mine.mystery && (
          <p className="box-info">
            Mystery Box · {pair.mine.mystery}
            {!completed && ' · Contents stay hidden until completion.'}
          </p>
        )}
        {completed && pair.theirs.sealed && <Unwrap id={match.id} />}
        <Exchange pair={pair} full busy={busy} />
        <div className="notice flex items-center gap-3" role="status">
          {completed ? (
            <PartyPopper size={22} />
          ) : pending ? (
            <ArrowRightLeft size={20} />
          ) : (
            <CheckCheck size={22} />
          )}
          {completed
            ? 'Swapped on ' +
              new Date(match.updatedAt).toLocaleDateString(undefined, {
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })
            : !pending
              ? 'All items are reserved. Pick a public meeting place in chat.'
              : accepted
                ? 'You accepted! Waiting for ' + firstName(partner) + ' to accept.'
                : match.accepted.includes(partner.id)
                  ? firstName(partner) + ' has accepted. Accept to reserve all items for this swap.'
                  : 'Both of you need to accept to reserve these items. You can chat first.'}
        </div>
        {completed && (
          <>
            <BeforeAfter pair={pair} />
            <RatePartner pair={pair} />
          </>
        )}
        <ErrorNotice error={error} />
        {pending && (
          <div className="actions">
            <button
              disabled={busy}
              className="btn outline red"
              onClick={() => open({ kind: 'decline', id: match.id })}
            >
              Decline
            </button>
            <button
              className="btn"
              disabled={busy || accepted}
              onClick={() => run(() => repo.accept(match.id, reviewed))}
            >
              {busy ? <Spinner /> : <Check size={18} />}
              {accepted ? 'Accepted' : 'Accept swap'}
            </button>
          </div>
        )}
        {match.status === 'confirmed' && <Handover pair={pair} />}
      </div>
    </Modal>
  )
}

export function Decision({ id, complete }: { id: string; complete: boolean }) {
  const { repo, toast, go, pairs, open } = useApp()
  const pair = pairs.find((p) => p.match.id === id)
  const [snapshot] = useState(pair)
  if (!pair || !snapshot || pair.match.revision !== snapshot.match.revision)
    return (
      <Modal title="Swap changed">
        <p className="modal-body">Open the latest exchange to continue.</p>
      </Modal>
    )
  const give = (pair.bundle?.give ?? [pair.mine]).map((i) => i.name).join(', ')
  const receive = (pair.bundle?.get ?? [pair.theirs]).map((i) => i.name).join(', ')
  const recipient = pair.loop?.at(-1)?.person ?? pair.partner
  return (
    <Confirm
      title={complete ? 'Check the physical exchange' : 'Decline this match?'}
      label={complete ? 'Confirm my handover' : 'Decline match'}
      danger={!complete}
      onConfirm={async () => {
        if (!complete) {
          await repo.decline(id)
          go('matches')
          toast('Match declined. Your item is still active.')
          return
        }
        const finished = await repo.complete(id, snapshot.match)
        if (finished) {
          go('items', 'swapped')
          if (pair.mine.mystery) open({ kind: 'swap', id })
          toast('Swap completed!')
        } else {
          open({ kind: 'swap', id })
          toast('Your handover was recorded.')
        }
      }}
    >
      {complete ? (
        <div className="stack">
          <p>
            I gave <strong>{give}</strong> to {recipient.name}.
          </p>
          <p>
            I received and checked <strong>{receive}</strong> from {pair.partner.name}.
          </p>
          <p>
            Only confirm after the physical exchange. The items stay reserved until everyone confirms.
          </p>
        </div>
      ) : (
        'This invitation will close. All items stay available for other matches.'
      )}
    </Confirm>
  )
}
