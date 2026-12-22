import { useState } from 'react'
import { ErrorNotice, useAction } from './Common'
import { useApp } from '../state'

export function Preferences() {
  const { data, me, repo, toast } = useApp()
  const { run, busy, error } = useAction()
  if (data.demoUsername || !repo.personal) return null
  return (
    <section className="panel">
      <details className="access">
        <summary>Private exchange preferences</summary>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            const values = Object.fromEntries(new FormData(e.currentTarget))
            void run(async () => {
              await repo.personal!('preferences', values)
              toast('Preferences saved')
            })
          }}
        >
          <label className="field">
            Interests
            <input
              name="interests"
              maxLength={200}
              defaultValue={me.interests}
              placeholder="Books, sports gear, cameras"
            />
          </label>
          <label className="field">
            Preferred public meeting place
            <input
              name="meetup"
              maxLength={120}
              defaultValue={me.meetup}
              placeholder="Library entrance"
            />
          </label>
          <label className="field">
            Usual availability
            <input
              name="availability"
              maxLength={100}
              defaultValue={me.availability}
              placeholder="Weekends"
            />
          </label>
          <p className="text-sm muted">
            Only you see these preferences. Leave your public location blank in Edit profile to hide it.
          </p>
          <button className="btn" disabled={busy}>
            Save preferences
          </button>
        </form>
      </details>
      {data.blockedMembers?.map(({ id, name }) => (
        <button
          key={id}
          disabled={busy}
          className="row-link"
          onClick={() => run(() => repo.personal!('unblock', { target: id }))}
        >
          Unblock {name}
        </button>
      ))}
      <ErrorNotice error={error} />
    </section>
  )
}

export function Safety({ target, message }: { target: string; message?: string }) {
  const { repo, open, data } = useApp()
  const [done, setDone] = useState(false)
  const { busy, run, error } = useAction()
  if (!repo.personal || data.demoUsername) return null
  return (
    <details className="access text-sm">
      <summary>{message ? 'Message options' : 'Report or block'}</summary>
      <div className="stack pt-2">
        {done ? (
          <p role="status">
            {repo.switchUser ? 'Recorded in this demo only.' : 'Report sent for review.'}
          </p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const reason = new FormData(e.currentTarget).get('reason')
              void run(async () => {
                await repo.personal!('report', { target, message, reason })
                setDone(true)
              })
            }}
          >
            <label className="field">
              Reason for report
              <textarea name="reason" minLength={3} maxLength={500} required />
            </label>
            <button className="btn small outline" disabled={busy}>
              Report {message ? 'message' : 'member'}
            </button>
          </form>
        )}
        <p>
          Blocking closes shared pending offers and stops new messages. Existing reservations and
          history remain.
        </p>
        <button
          className="btn small outline red"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await repo.personal!('block', { target })
              open(null)
            })
          }
        >
          Block member
        </button>
        <ErrorNotice error={error} />
      </div>
    </details>
  )
}
