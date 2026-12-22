import { GiftMascot } from './GiftMascot'
import { useState } from 'react'
import { Check, ShieldCheck } from 'lucide-react'
import { demoProfiles, nextSamples } from '../data/presenters'
import { useApp } from '../state'
import { ErrorNotice, Modal, Picture, Spinner, useAction } from './Common'
import { GoogleSignIn } from './GoogleSignIn'

export function DemoAccounts({ welcome = false }: { welcome?: boolean }) {
  const { repo, data, go } = useApp()
  const { busy, error, run } = useAction()
  const [joining, setJoining] = useState('')
  const switching = !!data.demoUsername
  if (!repo.signInDemo || (!switching && (!data.guest || !data.demoReady))) return null

  function choose(username: string) {
    setJoining(username)
    void run(async () => {
      await repo.signInDemo!(username)
      go('items')
    })
  }

  const chooser = (
    <section className={welcome ? 'demo-chooser welcome' : 'demo-chooser'} aria-label="Demo profiles">
      <div className="demo-copy">
        {welcome && <GiftMascot welcome />}
        {!switching && (
          <h2>
            Try GiftLoop — <span>No sign-up needed</span>
          </h2>
        )}
        <p className="muted">
          {switching
            ? 'Switch profiles to see their side of a swap. Only available items appear in Explore.'
            : 'Choose a demo profile and experience how GiftLoop works.'}
        </p>
        {welcome && (
          <div className="demo-google">
            <p className="text-sm font-semibold">Using your own items?</p>
            <GoogleSignIn repo={repo} />
          </div>
        )}
      </div>
      <div>
        <div className="demo-grid" aria-busy={busy}>
          {demoProfiles.map((person) => {
            const current = data.demoUsername === person.username
            const owner = switching && data.profiles.find((p) => p.name === person.name)
            const active = owner
              ? data.listings
                  .filter((i) => i.status === 'active' && i.ownerId === owner.id)
                  .sort((a, b) => b.createdAt - a.createdAt)
              : []
            const listing = active[0]
            const variant = data.demoCards?.[person.username]
            const sample = variant === 'next' ? nextSamples[person.username] : person
            const generic = !switching && variant === 'other'
            const available = !switching && (variant === 'starter' || variant === 'next')
            const cover = switching ? listing?.photo : !generic && sample.photo
            const pending = busy && joining === person.username
            const label = current ? 'Current profile' : 'Continue as ' + person.name.split(' ')[0]
            return (
              <button
                type="button"
                key={person.username}
                className="demo-card"
                disabled={current || busy}
                aria-current={current}
                aria-label={label}
                aria-describedby={'demo-' + person.username}
                onClick={() => choose(person.username)}
              >
                <span className="demo-cover">
                  <Picture src={cover || '/gift-mascot.webp'} alt="" />
                  <Picture src={person.avatar} alt="" className="demo-portrait" />
                </span>
                <span className="demo-details" id={'demo-' + person.username}>
                  <strong>{person.name}</strong>
                  {switching ? (
                    <>
                      <span>{listing?.name ?? 'No active listings'}</span>
                      <span>
                        {active.length ? active.length + ' available' : 'Add an item to swap'}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        {generic ? 'New listing' : (available ? '' : 'Sample · ') + sample.title}
                      </span>
                      <span>
                        {generic
                          ? 'View in demo'
                          : variant === 'empty'
                            ? 'No active listings'
                            : 'Wants ' + sample.wants[0]}
                      </span>
                    </>
                  )}
                </span>
                <span className="demo-enter">
                  {pending ? (
                    <>
                      <Spinner /> Signing in…
                    </>
                  ) : (
                    <>
                      {current && <Check size={15} />}
                      {label}
                    </>
                  )}
                </span>
              </button>
            )
          })}
        </div>
        <ErrorNotice error={error} />
        <p className="demo-safety">
          <ShieldCheck size={17} /> Shared demo. Keep personal details out of listings and chats.
        </p>
      </div>
    </section>
  )
  if (!switching) return chooser
  return (
    <Modal title="Switch Demo User" wide busy={busy}>
      <div className="modal-body">{chooser}</div>
    </Modal>
  )
}

const demoModes = [
  {
    mode: 'fresh',
    title: 'Fresh Start',
    description: 'Start with no listings. Add items one by one to see new matches.',
  },
  {
    mode: 'ready',
    title: 'Ready to Swap',
    description: 'Load all four items and two pending matches. Both sides can still decide.',
  },
] as const

export function PresenterReset() {
  const { repo, data, go, open, toast } = useApp()
  const { run, busy, error, setError } = useAction()
  const [mode, setMode] = useState<'fresh' | 'ready'>()
  const [confirmed, setConfirmed] = useState(false)
  if (!data.demoUsername || !repo.resetDemo) return null

  function reset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!mode || !confirmed || busy) return
    const code = event.currentTarget.elements.namedItem('presenter') as HTMLInputElement
    const value = code.value.trim()
    if (!value) return setError('Enter your presenter code.')
    code.value = ''
    void run(async () => {
      await repo.resetDemo!(mode, value)
      go('items')
      toast(mode === 'fresh' ? 'Demo reset. Add the first item.' : 'Demo reset. Two matches are ready.')
    })
  }

  return (
    <Modal title="Reset Demo" busy={busy}>
      <form className="modal-body stack" autoComplete="off" onSubmit={reset}>
        <fieldset className="grid gap-2" disabled={busy}>
          <legend className="mb-3 font-semibold">Choose how to start</legend>
          {demoModes.map((option) => (
            <label key={option.mode} className="demo-reset-option">
              <input
                type="radio"
                name="mode"
                aria-label={option.title}
                value={option.mode}
                checked={mode === option.mode}
                onChange={() => {
                  setMode(option.mode)
                  setConfirmed(false)
                }}
                required
              />
              <span>
                <strong>{option.title}</strong>
                <span className="block text-sm muted">{option.description}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          Presenter code
          <input type="password" name="presenter" autoComplete="off" required disabled={busy} />
        </label>
        <label className="flex items-start gap-3 text-sm cursor-pointer">
          <input
            type="checkbox"
            aria-label="Confirm reset"
            className="demo-check"
            checked={confirmed}
            required
            disabled={busy || !mode}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span>
            I confirm this will clear listings, matches, approvals and chats for all four demo accounts.
            This can’t be undone.
          </span>
        </label>
        <ErrorNotice error={error} />
        <div className="actions">
          <button className="btn outline" type="button" disabled={busy} onClick={() => open(null)}>
            Cancel
          </button>
          <button type="submit" className="btn danger" disabled={busy || !mode || !confirmed}>
            {busy && <Spinner />} Reset demo accounts
          </button>
        </div>
      </form>
    </Modal>
  )
}
