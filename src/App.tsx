import { lazy, Suspense } from 'react'
import { Radio } from 'lucide-react'
import { EmailAccess } from './components/EmailAccess'
import { discover, ringKey, loopIds } from './data/loops'
import { IncomingOffer } from './components/IncomingOffer'
import { MatchCelebration } from './components/MatchCelebration'
import { useEffect, useState, useRef } from 'react'
import {
  ArrowRightLeft,
  Bell,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Compass,
  LayoutGrid,
  MessageCircle,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { BundleEditor } from './components/Bundle'
import { demo } from './data/demo'
import { repository } from './data/firebase'
import type { Repository, Snapshot } from './data/types'
import {
  AppContext,
  pairsFor,
  swapNames,
  needsResponse,
  requestText,
  type Panel,
  type Pair,
  type Route,
  firstName,
  readableError,
  timeAgo,
  useApp,
} from './state'
import { DemoAccounts, PresenterReset } from './components/DemoAccounts'
import { GoogleSignIn } from './components/GoogleSignIn'
import { Avatar, Empty, Modal, Spinner } from './components/Common'
import { DeleteItem, ItemDetails, Items, ListingForm } from './pages/Items'
import { Explore, ExploreDetails } from './pages/Explore'
import { ChangeOffer } from './components/ChangeOffer'
import { Decision, Matches, SwapDetails } from './pages/Matches'
import { LoopFinder } from './components/LoopFinder'
import { Chats } from './pages/Chats'
import { ProfileEdit, ProfilePage, ResetDemo, UserSwitch } from './pages/Profile'

const Live = lazy(() => import('./plaza/Live'))
const pages = {
  items: { label: 'My Items', icon: LayoutGrid, page: Items },
  explore: { label: 'Explore', icon: Compass, page: Explore },
  matches: { label: 'Matches', icon: ArrowRightLeft, page: Matches },
  live: { label: 'Live', icon: Radio, page: Live },
  chats: { label: 'Chats', icon: MessageCircle, page: Chats },
  profile: { label: 'Profile', icon: UserRound, page: ProfilePage },
}
function getRoute() {
  const [key, detail = ''] = window.location.hash.slice(1).split('/')
  return {
    route: Object.hasOwn(pages, key) ? (key as Route) : ('items' as Route),
    detail,
    playTown: false,
  }
}
export default function App() {
  const [repo, setRepo] = useState(repository)
  return <Session key={repo === demo ? 'demo' : 'live'} repo={repo} tryDemo={() => setRepo(demo)} />
}
function Session({ repo, tryDemo }: { repo: Repository; tryDemo: () => void }) {
  const [data, setData] = useState<Snapshot>()
  const [error, setError] = useState('')
  useEffect(
    () =>
      repo.subscribe(
        (state) => {
          setData(state)
          setError('')
        },
        (e) => setError(readableError(e)),
        () => setData(undefined),
      ),
    [repo],
  )
  if (error && !data)
    return (
      <Empty
        icon={CircleAlert}
        title="We couldn’t open GiftLoop"
        action={
          <div className="flex flex-col items-center gap-4">
            <button className="btn" onClick={() => location.reload()}>
              Try again
            </button>
            <GoogleSignIn repo={repo} />
            <EmailAccess repo={repo} />
            {repo !== demo && (
              <button className="text-sm font-bold underline" onClick={tryDemo}>
                Open temporary demo
              </button>
            )}
          </div>
        }
      >
        {error}
      </Empty>
    )
  if (!data)
    return (
      <div className="loading" role="status">
        <Spinner />
        Opening GiftLoop…
      </div>
    )
  return (
    <>
      <ConnectionNotice error={error} />
      <Workspace key={data.uid} repo={repo} data={data} />
    </>
  )
}
function ConnectionNotice({ error }: { error: string }) {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('offline', update)
    window.addEventListener('online', update)
    return () => {
      window.removeEventListener('offline', update)
      window.removeEventListener('online', update)
    }
  }, [])
  return !online || error ? (
    <div className="connection-note" role="status">
      {!online
        ? "You're offline. Live changes may be delayed."
        : 'Refresh failed. Showing the last update while we reconnect.'}
    </div>
  ) : null
}
function Workspace({ repo, data }: { repo: Repository; data: Snapshot }) {
  const [{ route, detail, playTown }, setRoute] = useState(getRoute)
  const activeHash = useRef(window.location.hash)
  const [panel, open] = useState<Panel | null>(null)
  const [note, setNote] = useState<{ text: string; error: boolean; offer?: Pair }>()
  const timer = useRef<number>(0)
  const me = data.profiles.find((p) => p.id === data.uid)!
  const items = data.listings.filter((i) => i.ownerId === me.id && i.status !== 'deleted')
  const pairs = pairsFor(data)
  const [seen, setSeen] = useState<Record<string, number>>({})
  function markRead(keys: string[]) {
    setSeen((old) => ({ ...old, ...Object.fromEntries(keys.map((k) => [k, Date.now()])) }))
    repo.markRead?.(keys).catch((e) => toast(readableError(e), true))
  }
  function go(to: Route, id = '', playTown = false) {
    open(null)
    // Apply internal navigation once. A delayed hashchange must not close a newly opened dialog.
    window.location.hash = to + (id ? '/' + id : '')
    activeHash.current = window.location.hash
    setRoute({ route: to, detail: id, playTown })
    window.scrollTo(0, 0)
  }
  function toast(text: string, error = false, offer?: Pair) {
    window.clearTimeout(timer.current)
    setNote({ text, error, offer })
    timer.current = window.setTimeout(() => setNote(undefined), 3400)
  }
  useEffect(() => {
    function changed() {
      if (activeHash.current === window.location.hash) return
      activeHash.current = window.location.hash
      open(null)
      setRoute(getRoute())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', changed)
    changed()
    return () => {
      window.removeEventListener('hashchange', changed)
      window.clearTimeout(timer.current)
    }
  }, [])
  useEffect(() => {
    document.title = 'GiftLoop · ' + pages[route].label
  }, [route])
  const openedAt = useRef(Date.now())
  const previous = useRef(data)
  useEffect(() => {
    // Alert on a live change, never replay a backlog on initial subscription.
    const before = previous.current
    previous.current = data
    if (before === data) return
    const fresh = pairs.filter(
      ({ match }) =>
        match.status === 'pending' &&
        match.requestedBy !== me.id &&
        !before.matches.some((old) => old.id === match.id && old.createdAt === match.createdAt),
    )
    if (me.notifyMatches && fresh.length) {
      toast(
        fresh.length === 1
          ? requestText(fresh[0]) || 'New match with ' + firstName(fresh[0].partner) + '!'
          : 'You have ' + fresh.length + ' new matches!',
        false,
        fresh.find((p) => !!p.match.requestedBy && !p.loop),
      )
      return
    }
    if (me.notifyMatches && before.uid === data.uid) {
      const routes = (snapshot: Snapshot) =>
        discover(snapshot, { viewer: me.id, min: 3, max: 8, limit: 12 }).loops.map((r) =>
          ringKey(loopIds(r)),
        )
      const old = new Set(routes(before))
      if (routes(data).some((k) => !old.has(k)))
        toast('A new circular exchange is available in Loop Finder.')
    }
    const last = data.messages.at(-1)
    if (
      me.notifyMessages &&
      last &&
      last.senderId !== me.id &&
      last.createdAt >= openedAt.current &&
      !before.messages.some((m) => m.id === last.id) &&
      !(route === 'chats' && detail === last.matchId)
    ) {
      const from = data.profiles.find((person) => person.id === last.senderId)
      if (from) toast('New message from ' + firstName(from))
    }
  }, [data, detail, route, me, pairs])
  const Page = pages[route].page
  return (
    <AppContext.Provider
      value={{
        data,
        repo,
        items,
        pairs,
        me,
        go,
        route,
        detail,
        playTown,
        open,
        toast,
        seen: { ...data.seen, ...seen },
        markRead,
      }}
    >
      <button className="skip" onClick={() => document.getElementById('content')?.focus()}>
        Skip to content
      </button>
      <Header />
      <MatchCelebration />
      <main
        id="content"
        tabIndex={-1}
        key={'page-' + route}
        className={'frame main ' + (route === 'chats' && detail ? 'chat-page' : '')}
      >
        <Suspense fallback={<Spinner />}>
          <Page />
        </Suspense>
      </main>
      {panel && <Overlay panel={panel} key={panel.kind} />}
      {note && (
        <div role="status" className="toast">
          {note.offer ? (
            <IncomingOffer key={note.offer.match.id} pair={note.offer} />
          ) : note.error ? (
            <CircleAlert size={18} />
          ) : (
            <CheckCircle2 size={18} />
          )}
          {note.text}
        </div>
      )}
    </AppContext.Provider>
  )
}

function notifications({ pairs, me, data }: ReturnType<typeof useApp>) {
  const alerts: { id: string; text: string; time: number; chat: boolean }[] = []
  for (const pair of pairs) {
    const { match, mine, theirs, partner } = pair
    if (
      me.notifyMatches &&
      !(
        match.status === 'pending' &&
        !pair.loop &&
        match.requestedBy === me.id &&
        !match.accepted.includes(partner.id)
      )
    ) {
      let text =
        requestText(pair) ||
        mine.name + ' matched with ' + firstName(partner) + '’s ' + theirs.name + '.'
      if (pair.bundle && match.status !== 'pending')
        text =
          (match.status === 'confirmed' ? 'Confirmed' : 'Completed') +
          ' · ' +
          match.itemIds.length +
          '-item bundle with ' +
          firstName(partner)
      else if (match.status === 'confirmed')
        text =
          (data.demoUsername ? 'Swap arranged with ' : 'Swap confirmed with ') +
          swapNames(pair) +
          ' for ' +
          theirs.name +
          '.'
      else if (match.status === 'completed')
        text = 'You swapped ' + mine.name + ' for ' + theirs.name + '.'
      else if (!pair.loop && match.accepted.includes(partner.id))
        text = firstName(partner) + ' accepted the swap for ' + mine.name + '.'
      alerts.push({ id: match.id, text, time: match.updatedAt, chat: false })
    }
    const latest = data.messages.filter((m) => m.matchId === match.id && m.senderId !== me.id).at(-1)
    if (latest && me.notifyMessages)
      alerts.push({
        id: match.id,
        text:
          (data.profiles.find((p) => p.id === latest.senderId)?.name ?? partner.name) +
          (latest.text ? ' sent “' + latest.text + '”' : ' sent a photo.'),
        time: latest.createdAt,
        chat: true,
      })
  }
  return alerts.sort((a, b) => b.time - a.time)
}

function Header() {
  const app = useApp()
  const { me, route, open, go, pairs, repo, seen, markRead } = app
  const alerts = notifications(app)
  const count = pairs.filter(needsResponse).length
  const chats =
    me.notifyMessages &&
    pairs.some(({ match }) => {
      const last = app.data.messages.filter((m) => m.matchId === match.id).at(-1)
      return last && last.senderId !== me.id && last.createdAt > (seen[match.id] || 0)
    })
  const [menu, setMenu] = useState(false)
  const popup = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function close(e: Event) {
      if (!popup.current?.contains(e.target as Node)) setMenu(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenu(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('focusin', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('focusin', close)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  return (
    <header className="nav-bar">
      <div className="frame nav-inner">
        <button className="wordmark" onClick={() => go('items')}>
          <img src="/gift.svg" alt="" />
          <span>
            GiftLoop
            {repo.switchUser && <span className="demo-badge">Local demo</span>}
            {app.data.demoUsername && <span className="demo-badge">Demo Mode · {firstName(me)}</span>}
          </span>
        </button>
        <nav aria-label="Main">
          {(Object.keys(pages) as Route[]).map((key) => {
            const { icon: Icon, label } = pages[key]
            return (
              <button
                key={key}
                aria-current={route === key ? 'page' : undefined}
                onClick={() => go(key)}
              >
                <Icon size={20} strokeWidth={route === key ? 2.3 : 2} />
                <span>{label}</span>
                {key === 'live' && <i className="live-dot" />}
                {key === 'matches' && count > 0 && me.notifyMatches && (
                  <span className="badge">{count}</span>
                )}
                {key === 'chats' && chats && <i className="dot" />}
              </button>
            )
          })}
        </nav>
        <div className="flex items-center gap-3 sm:gap-6">
          <button
            className="icon-btn bell"
            aria-label="Notifications"
            onClick={() => {
              markRead(['alerts'])
              open({ kind: 'alerts' })
            }}
          >
            <Bell size={23} />
            {alerts.some((a) => a.time > (seen.alerts ?? 0)) && <i className="dot" />}
          </button>
          <div className="relative" ref={popup}>
            <button
              className="user-menu"
              aria-label="Account menu"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Avatar person={me} />
              <ChevronDown size={17} />
            </button>
            {menu && (
              <div className="popup account-menu">
                <div className="px-3 py-2.5">
                  <strong>{me.name}</strong>
                  <div className="text-xs muted">{repo.switchUser ? 'Demo mode' : me.location}</div>
                </div>
                <button
                  onClick={() => {
                    setMenu(false)
                    go('profile')
                  }}
                >
                  <UserRound size={17} />
                  My profile
                </button>
                {(repo.switchUser || app.data.demoUsername) && (
                  <button
                    onClick={() => {
                      setMenu(false)
                      open({ kind: 'user' })
                    }}
                  >
                    <UsersRound size={17} />
                    {app.data.demoUsername ? 'Switch Demo User' : 'Switch demo user'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}

function Overlay({ panel }: { panel: Panel }) {
  const app = useApp()
  const { open, go, pairs } = app
  switch (panel.kind) {
    case 'bundle':
      return <BundleEditor target={panel.target} previous={panel.previous} />
    case 'finder':
      return <LoopFinder local={panel.local} />
    case 'listing':
      return (
        <ListingForm
          boxTarget={panel.boxTarget}
          item={panel.item}
          wantedId={panel.wantedId}
          returnToOffer={panel.returnToOffer}
        />
      )
    case 'explore':
      return <ExploreDetails id={panel.id} offerId={panel.offerId} />
    case 'delete':
      return <DeleteItem item={panel.item} />
    case 'item':
      return <ItemDetails item={panel.item} />
    case 'counter':
      return <ChangeOffer id={panel.id} />
    case 'swap':
      return <SwapDetails pair={pairs.find((p) => p.match.id === panel.id)} />
    case 'decline':
    case 'complete':
      return <Decision id={panel.id} complete={panel.kind === 'complete'} />
    case 'profile':
      return app.data.demoUsername ? null : <ProfileEdit />
    case 'user':
      return app.data.demoUsername ? <DemoAccounts /> : <UserSwitch />
    case 'reset':
      return app.data.demoUsername ? <PresenterReset /> : <ResetDemo />
    case 'photo':
      return (
        <Modal title="Shared photo" wide>
          <img className="w-full max-h-[72dvh] object-contain" src={panel.url} alt="Shared photo" />
        </Modal>
      )
    case 'alerts': {
      const alerts = notifications(app)
      return (
        <Modal title="Notifications">
          <div className="modal-body">
            {alerts.map(({ chat, id, time, text }) => (
              <button
                key={id + chat}
                className="row-link"
                onClick={() => (chat ? go('chats', id) : open({ kind: 'swap', id }))}
              >
                {chat ? <MessageCircle size={19} /> : <ArrowRightLeft size={19} />}
                <span className="min-w-0">
                  <span className="line-clamp-2">{text}</span>
                  <span className="muted block text-xs mt-1">{timeAgo(time)}</span>
                </span>
              </button>
            ))}
            {!alerts.length && (
              <p className="muted">
                No notifications yet. You can choose which updates to see in Profile.
              </p>
            )}
          </div>
        </Modal>
      )
    }
  }
}
