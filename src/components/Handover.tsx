import { lazy, Suspense, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { MapPin, CalendarDays } from 'lucide-react'
import { ErrorNotice, useAction } from './Common'
import { useApp, type Pair } from '../state'
import type { MeetOp, Match } from '../data/types'

const AreaDistance = lazy(() => import('./AreaDistance'))
function calendar(m: Match) {
  const stamp = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
  const { place, time } = m.meeting!
  const data = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GiftLoop//EN',
    'BEGIN:VEVENT',
    'UID:' + m.id + '@giftloop',
    'DTSTAMP:' + stamp(Date.now()),
    'DTSTART:' + stamp(time),
    'DTEND:' + stamp(time + 1800000),
    'SUMMARY:GiftLoop handover',
    'LOCATION:' + place.replace(/[\r\n;,\\]/g, ' '),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(data)
}
export function Handover({ pair }: { pair: Pair }) {
  const { me, open, repo, go, toast } = useApp()
  const { match: m } = pair
  const { busy, run, error } = useAction()
  const [code, setCode] = useState('')
  const [reason, change] = useState('')
  const [verification, enter] = useState('')
  const [cancel, ask] = useState(false)
  function act(op: MeetOp, args: Record<string, unknown> = {}) {
    return run(async () => {
      const result = await repo.meet(m, op, args)
      if (op === 'code') setCode(result)
      if (op === 'cancel') {
        go('items')
        toast('Exchange cancelled. Items released.')
      }
    })
  }
  const receipts = m.receipts ?? []
  if (m.disputed)
    return (
      <p role="alert" className="error-note">
        Dispute recorded. Items remain reserved pending review. Do not continue the handover.
      </p>
    )
  const received = receipts.includes(me.id)
  return (
    <section className="stack handover">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3>
          {receipts.length || m.arrived?.length
            ? 'Handover in progress'
            : m.meeting
              ? 'Exchange scheduled'
              : 'Items reserved'}
        </h3>
        <span className="text-sm muted">
          {receipts.length} of {m.userIds.length} handovers
        </span>
      </div>
      <Suspense fallback={null}>
        <AreaDistance from={me.location} to={pair.partner.location} />
      </Suspense>
      {m.meeting && (
        <div className="notice">
          <MapPin size={17} />
          {m.meeting.place} · {new Date(m.meeting.time).toLocaleString()}
          <a className="block mt-2 underline" download="GiftLoop.ics" href={calendar(m)}>
            Add to calendar
          </a>
        </div>
      )}
      {!receipts.length && !m.arrived?.length && (
        <details className="access">
          <summary>
            <CalendarDays size={17} />
            Schedule meetup
          </summary>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const fields = new FormData(e.currentTarget)
              void act('schedule', {
                place: fields.get('place'),
                time: new Date(String(fields.get('time'))).getTime(),
              })
            }}
          >
            <p className="muted text-sm">
              Agree in chat first. Choose a public entrance, never a home address.
            </p>
            <label className="field">
              Public venue
              <input
                name="place"
                list="venues"
                minLength={2}
                maxLength={120}
                defaultValue={me.meetup}
                required
              />
            </label>
            <datalist id="venues">
              <option>Library entrance</option>
              <option>Community centre reception</option>
              <option>Station information desk</option>
            </datalist>
            <label className="field">
              Meet at
              <input name="time" required type="datetime-local" />
            </label>
            <button disabled={busy} className="btn small">
              Save meetup
            </button>
          </form>
        </details>
      )}
      <div className="flex gap-2 flex-wrap">
        <button
          className="btn small outline"
          disabled={busy || m.arrived?.includes(me.id)}
          onClick={() => act('arrive')}
        >
          {m.arrived?.includes(me.id) ? 'You arrived' : 'I’ve arrived'} · {m.arrived?.length ?? 0}/
          {m.userIds.length}
        </button>
      </div>
      <details className="access">
        <summary>Check exchange codes</summary>
        <div className="stack">
          <p className="text-sm">
            Optional check. Show your code to the person collecting your item. Enter the code from{' '}
            {pair.partner.name}. A code never confirms receipt.
          </p>
          <button className="btn small outline" disabled={busy} onClick={() => act('code')}>
            Create 5-minute code
          </button>
          {code && (
            <div className="mx-auto text-center">
              <QRCodeSVG title="Temporary handover code" value={code} size={144} marginSize={3} />
              <strong>{code}</strong>
            </div>
          )}
          {m.verified?.includes(me.id) ? (
            <p role="status">Supplier code verified</p>
          ) : (
            <>
              <label className="field">
                Supplier code
                <input
                  autoComplete="off"
                  value={verification}
                  onChange={(e) => enter(e.target.value)}
                />
              </label>
              <button
                className="btn small"
                disabled={busy || !verification}
                onClick={() => act('verify', { code: verification })}
              >
                Verify code
              </button>
            </>
          )}
        </div>
      </details>
      {received ? (
        <p className="notice" role="status">
          Your handover is confirmed. Waiting for the others.
        </p>
      ) : (
        <button className="btn" onClick={() => open({ kind: 'complete', id: m.id })}>
          Confirm handover
        </button>
      )}
      <details className="access">
        <summary>Report a problem or cancel</summary>
        <div className="stack">
          <label className="field">
            What went wrong?
            <textarea value={reason} maxLength={500} onChange={(e) => change(e.target.value)} />
          </label>
          <button
            className="btn small outline red"
            disabled={busy || reason.trim().length < 3}
            onClick={() => act('dispute', { reason })}
          >
            Open dispute and freeze handovers
          </button>
          {!receipts.length && (
            <button
              disabled={busy}
              className="btn small outline red"
              onClick={() => (cancel ? act('cancel') : ask(true))}
            >
              {cancel ? 'Release all items and cancel' : 'Cancel exchange'}
            </button>
          )}
        </div>
      </details>
      <ErrorNotice error={error} />
    </section>
  )
}
