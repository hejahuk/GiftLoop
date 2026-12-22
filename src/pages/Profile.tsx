import { Preferences } from '../components/Privacy'
import { EmailAccess } from '../components/EmailAccess'
import { demoTrades } from '../components/DemoTrades'
import { DemoAccounts } from '../components/DemoAccounts'
import { EcoGarden } from '../components/EcoGarden'
import { GoogleSignIn } from '../components/GoogleSignIn'
import { Score } from '../components/Rating'
import { useState } from 'react'
import {
  ArrowRightLeft,
  Check,
  ChevronRight,
  History,
  LogOut,
  MapPin,
  MessageCircle,
  PackageOpen,
  Pencil,
  RotateCcw,
  UsersRound,
} from 'lucide-react'
import {
  Avatar,
  Confirm,
  ErrorNotice,
  Modal,
  PhotoPicker,
  Spinner,
  useAction,
} from '../components/Common'
import { useApp } from '../state'

const notifications = [
  { key: 'notifyMatches', label: 'Matches and swap updates', icon: ArrowRightLeft },
  { key: 'notifyMessages', label: 'New messages', icon: MessageCircle },
] as const

export function ProfilePage() {
  const { me, items, repo, open, go, data, pairs } = useApp()
  const { busy, run, error } = useAction()
  const account = useAction()
  const active = items.filter((item) => item.status === 'active').length
  const { grouped } = demoTrades(pairs, data.demoUsername)
  const reserved = items.filter(
    (item) => item.status === 'reserved' && !grouped.has(item.swapId ?? ''),
  ).length
  const swapped = items.filter((item) => item.status === 'swapped').length
  return (
    <>
      <div className="heading">
        <h1>Profile</h1>
      </div>
      <div className="grid gap-[18px] md:grid-cols-2">
        <div className="stack">
          <section className="panel @container md:flex md:flex-col md:grow md:justify-center">
            <div className="mb-5 flex flex-col gap-5 @md:flex-row @md:items-center @md:justify-between">
              <div className="flex min-w-0 items-center gap-4">
                <Avatar person={me} size={80} />
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <h2>{me.name}</h2>
                  <p className="muted mt-1 flex items-start gap-1 text-sm">
                    <MapPin size={15} className="mt-0.5 shrink-0" />
                    {me.location || 'Add your location'}
                  </p>
                  <Score person={me} />
                </div>
              </div>

              {data.demoUsername ? (
                <button className="btn small" onClick={() => open({ kind: 'user' })}>
                  <UsersRound size={17} /> Switch Demo User
                </button>
              ) : (
                <button className="btn outline small" onClick={() => open({ kind: 'profile' })}>
                  <Pencil size={16} /> Edit profile
                </button>
              )}
            </div>
            <div className="border-t border-[var(--line)] pt-2">
              <button className="row-link" onClick={() => go('items', 'active')}>
                <PackageOpen size={20} /> Active listings{' '}
                <span className="muted ml-auto">{active}</span>
                <ChevronRight size={17} />
              </button>
              <button className="row-link" onClick={() => go('items', 'reserved')}>
                <ArrowRightLeft size={20} />{' '}
                {data.demoUsername ? 'Arranged items' : 'Items in progress'}
                <span className="muted ml-auto">{reserved}</span>
                <ChevronRight size={17} />
              </button>
              <button className="row-link" onClick={() => go('items', 'swapped')}>
                <History size={20} /> Swap history <span className="muted ml-auto">{swapped}</span>
                <ChevronRight size={17} />
              </button>
            </div>
          </section>
          <Preferences />
          <EcoGarden />
        </div>
        <div className="stack">
          <section className="panel">
            <h2 className="mb-2">In-app notifications</h2>
            {notifications.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                className="row-link"
                role="switch"
                aria-checked={me[key]}
                disabled={busy}
                onClick={() => run(() => repo.editProfile({ [key]: !me[key] }))}
              >
                <Icon size={20} />
                {label}
                <span
                  className={
                    'ml-auto flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ' +
                    (me[key] ? 'bg-[var(--green)]' : 'bg-stone-300')
                  }
                >
                  <span
                    className={
                      'size-5 rounded-full bg-white shadow-sm transition-transform ' +
                      (me[key] ? 'translate-x-5' : '')
                    }
                  />
                </span>
              </button>
            ))}
            <ErrorNotice error={error} />
          </section>
          <section className="panel md:grow">
            {data.demoUsername ? (
              <>
                <h2>Demo Mode</h2>
                <p className="muted mt-1 mb-2 text-sm">
                  Everyone who tries this demo can see its listings and chats. Signing out keeps your
                  progress.
                </p>
                <button
                  className="row-link"
                  disabled={account.busy}
                  onClick={() => account.run(() => repo.signOut!())}
                >
                  {account.busy ? <Spinner /> : <LogOut size={19} />} Sign out
                </button>
                <button
                  className="row-link red"
                  disabled={account.busy}
                  onClick={() => open({ kind: 'reset' })}
                >
                  <RotateCcw size={19} /> Reset Demo
                  <span className="ml-auto text-xs muted" aria-hidden>
                    Presenter only
                  </span>
                </button>
              </>
            ) : repo.switchUser ? (
              <>
                <h2>Demo mode</h2>
                <p className="muted mt-1 mb-2 text-sm">
                  This temporary demo resets on refresh. Switch users to see both sides of a swap.
                </p>
                <button className="row-link" onClick={() => open({ kind: 'user' })}>
                  <UsersRound size={20} /> Switch demo user{' '}
                  <ChevronRight className="ml-auto" size={17} />
                </button>
                <button className="row-link red" onClick={() => open({ kind: 'reset' })}>
                  <RotateCcw size={19} /> Reset demo
                </button>
              </>
            ) : (
              <>
                <h2 className="mb-2">Account</h2>
                {data.guest ? (
                  <>
                    <p className="muted mb-3 text-sm">
                      {items.length
                        ? 'Signing in switches accounts. Your guest listings will stay with this temporary guest account.'
                        : 'Sign in before listing to access your swaps on another device. Guest access ends on refresh.'}
                    </p>
                    <GoogleSignIn repo={repo} />
                    <EmailAccess repo={repo} />
                  </>
                ) : (
                  <>
                    <p className="muted text-sm break-all">
                      Signed in with {data.provider === 'email' ? 'email' : 'Google'}
                      {data.email && ' · ' + data.email}
                    </p>
                    <button
                      className="row-link red"
                      disabled={account.busy}
                      onClick={() => account.run(() => repo.signOut!())}
                    >
                      {account.busy ? <Spinner /> : <LogOut size={19} />} Sign out
                    </button>
                  </>
                )}
              </>
            )}
            <ErrorNotice error={account.error} />
          </section>
        </div>
      </div>
      {data.guest && data.demoReady && (
        <div className="demo-profile">
          <DemoAccounts />
        </div>
      )}
    </>
  )
}

export function ProfileEdit() {
  const { me, repo, open, toast } = useApp()
  const { busy, run, error, setError } = useAction()
  const [file, setFile] = useState<Blob | null>(null)
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const name = String(fields.get('name') ?? '').trim()
    const location = String(fields.get('location') ?? '').trim()
    if (!name) return setError('Enter a display name.')
    void run(async () => {
      const photo = file ? await repo.upload(file, 'profiles') : me.photo
      await repo.editProfile({ name, location, photo })
      open(null)
      toast('Profile updated')
    })
  }
  return (
    <Modal title="Edit profile" busy={busy}>
      <form className="modal-body stack" onSubmit={submit}>
        <PhotoPicker original={me.photo} photo={file} setPhoto={setFile} round />
        <label className="field">
          Display name
          <input name="name" defaultValue={me.name} autoComplete="name" required maxLength={100} />
        </label>
        <div>
          <label className="field">
            General location
            <input
              name="location"
              defaultValue={me.location}
              placeholder="City or neighborhood"
              maxLength={140}
            />
          </label>
          <p className="muted mt-2 text-sm">
            Enter your city or “Neighborhood, City” for local matches. Leave out your street address.
          </p>
        </div>
        <ErrorNotice error={error} />
        <div className="actions">
          <button type="button" className="btn outline" onClick={() => open(null)} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={busy}>
            {busy && <Spinner />}Save changes
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function UserSwitch() {
  const { me, data, repo, go } = useApp()
  const { busy, run, error } = useAction()
  return (
    <Modal title="Switch demo user" busy={busy}>
      <div className="modal-body">
        {data.profiles.map((person) => (
          <button
            key={person.id}
            className="row-link"
            aria-current={person.id === me.id}
            disabled={busy}
            onClick={() =>
              run(async () => {
                await repo.switchUser!(person.id)
                go('items')
              })
            }
          >
            <Avatar person={person} size={44} />
            <span className="min-w-0 text-left">
              <span className="block truncate font-bold">{person.name}</span>
              <span className="muted block truncate text-sm">{person.location}</span>
            </span>
            {person.id === me.id && <Check size={20} className="ml-auto text-[var(--green)]" />}
          </button>
        ))}
        <ErrorNotice error={error} />
      </div>
    </Modal>
  )
}

export function ResetDemo() {
  const { repo, go, toast } = useApp()
  return (
    <Confirm
      title="Reset demo?"
      label="Reset demo"
      danger
      onConfirm={async () => {
        await repo.reset!()
        go('items')
        toast('Demo reset')
      }}
    >
      This restores the sample profiles, listings and chats. All changes made in this browser’s demo
      will be lost.
    </Confirm>
  )
}
