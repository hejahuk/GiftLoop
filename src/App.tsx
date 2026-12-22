import { useEffect, useState, useRef } from 'react'
import {
  ArrowRightLeft,
  Bell,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  LayoutGrid,
  MessageCircle,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { demo } from './data/demo'
import type { Repository, Snapshot } from './data/types'
import {
  AppContext,
  pairsFor,
  type Panel,
  type Route,
  firstName,
  readableError,
  timeAgo,
  useApp,
} from './state'
import { Avatar, Empty, Modal, Spinner } from './components/Common'
import { DeleteItem, ItemDetails, Items, ListingForm } from './pages/Items'
import { Decision, Matches, SwapDetails } from './pages/Matches'
import { Chats } from './pages/Chats'
import { ProfileEdit, ProfilePage, ResetDemo, UserSwitch } from './pages/Profile'

const env = import.meta.env
const firebaseEnabled = Boolean(
  env.VITE_FIREBASE_PROJECT_ID &&
  env.VITE_FIREBASE_API_KEY &&
  env.VITE_FIREBASE_AUTH_DOMAIN &&
  env.VITE_FIREBASE_STORAGE_BUCKET &&
  env.VITE_FIREBASE_APP_ID,
)
const pages = {
  items: { label: 'My Items', icon: LayoutGrid, page: Items },
  matches: { label: 'Matches', icon: ArrowRightLeft, page: Matches },
  chats: { label: 'Chats', icon: MessageCircle, page: Chats },
  profile: { label: 'Profile', icon: UserRound, page: ProfilePage },
}
function getRoute() {
  const [key, detail = ''] = window.location.hash.slice(1).split('/')
  return { route: Object.hasOwn(pages, key) ? (key as Route) : ('items' as Route), detail }
}
function read(key: string) {
  try {
    return localStorage.getItem('giftloop-' + key)
  } catch {
    return null
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem('giftloop-' + key, value)
  } catch {
    /* Private session */
  }
}

export default function App() {
  const [repo, setRepo] = useState<Repository | null>(
    firebaseEnabled && read('mode') === 'firebase' ? null : demo,
  )
  const [data, setData] = useState<Snapshot>()
  const [error, setError] = useState('')
  function returnToDemo() {
    write('mode', 'demo')
    setError('')
    setData(undefined)
    setRepo(demo)
    window.location.hash = 'items'
  }
  useEffect(() => {
    if (repo)
      return repo.subscribe(
        (state) => {
          if (!state.uid) returnToDemo()
          else {
            setError('')
            setData(state)
          }
        },
        (e) => setError(readableError(e)),
      )
    let stop = false
    import('./data/firebase')
      .then(({ firebaseRepo }) => {
        if (!stop) setRepo(firebaseRepo)
      })
      .catch((e) => setError(readableError(e)))
    return () => {
      stop = true
    }
  }, [repo])
  async function login() {
    const { firebaseRepo } = await import('./data/firebase')
    await firebaseRepo.signIn!()
    write('mode', 'firebase')
    window.location.hash = 'items'
    setData(undefined)
    setRepo(firebaseRepo)
  }
  if (error)
    return (
      <Empty
        icon={CircleAlert}
        title="We couldn’t open GiftLoop"
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <button className="btn" onClick={() => location.reload()}>
              Try again
            </button>
            {repo !== demo && (
              <button className="btn outline" onClick={returnToDemo}>
                Open demo
              </button>
            )}
          </div>
        }
      >
        {error}
      </Empty>
    )
  if (!data || !repo || !data.profiles.some((p) => p.id === data.uid))
    return (
      <div className="loading">
        <Spinner /> Opening GiftLoop…
      </div>
    )
  return <Workspace key={data.uid} repo={repo} data={data} login={login} />
}

function Workspace({
  repo,
  data,
  login,
}: {
  repo: Repository
  data: Snapshot
  login: () => Promise<void>
}) {
  const [{ route, detail }, setRoute] = useState(getRoute)
  const [panel, open] = useState<Panel | null>(null)
  const [note, setNote] = useState<{ text: string; error: boolean }>()
  const timer = useRef<number>(0)
  const me = data.profiles.find((p) => p.id === data.uid)!
  const items = data.listings.filter((i) => i.ownerId === me.id && i.status !== 'deleted')
  const pairs = pairsFor(data)
  const key = 'seen-' + data.uid
  const [seen, setSeen] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(read(key) || '{}')
    } catch {
      return {}
    }
  })
  function markRead(keys: string[]) {
    setSeen((old) => {
      const value = { ...old }
      for (const k of keys) value[k] = Date.now()
      write(key, JSON.stringify(value))
      return value
    })
  }
  function go(to: Route, id = '') {
    open(null)
    window.location.hash = to + (id ? '/' + id : '')
    setRoute({ route: to, detail: id })
    window.scrollTo(0, 0)
  }
  function toast(text: string, error = false) {
    window.clearTimeout(timer.current)
    setNote({ text, error })
    timer.current = window.setTimeout(() => setNote(undefined), 3400)
  }
  useEffect(() => {
    function changed() {
      open(null)
      setRoute(getRoute())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', changed)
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
        !before.matches.some((old) => old.id === match.id && old.createdAt === match.createdAt),
    )
    if (me.notifyMatches && fresh.length) {
      toast(
        fresh.length === 1
          ? 'New match with ' + firstName(fresh[0].partner) + '!'
          : 'You have ' + fresh.length + ' new matches!',
      )
      return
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
      const from = pairs.find((p) => p.match.id === last.matchId)?.partner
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
        open,
        toast,
        firebaseEnabled,
        login,
        seen,
        markRead,
      }}
    >
      <Header />
      <main className={'frame main ' + (route === 'chats' && detail ? 'chat-page' : '')}>
        <Page />
      </main>
      {panel && <Overlay panel={panel} key={panel.kind} />}
      {note && (
        <div role="status" className="toast">
          {note.error ? <CircleAlert size={18} /> : <CheckCircle2 size={18} />}
          {note.text}
        </div>
      )}
    </AppContext.Provider>
  )
}

function notifications({ pairs, me, data }: ReturnType<typeof useApp>) {
  const alerts: { id: string; text: string; time: number; chat: boolean }[] = []
  for (const { match, mine, theirs, partner } of pairs) {
    if (me.notifyMatches) {
      let text = mine.name + ' matched with ' + firstName(partner) + '’s ' + theirs.name + '.'
      if (match.status === 'confirmed')
        text = 'Swap confirmed with ' + partner.name + ' for ' + theirs.name + '.'
      else if (match.status === 'completed')
        text = 'You swapped ' + mine.name + ' for ' + theirs.name + '.'
      else if (match.accepted.includes(partner.id))
        text = firstName(partner) + ' accepted your match for ' + mine.name + '.'
      alerts.push({ id: match.id, text, time: match.updatedAt, chat: false })
    }
    const latest = data.messages.filter((m) => m.matchId === match.id && m.senderId !== me.id).at(-1)
    if (latest && me.notifyMessages)
      alerts.push({
        id: match.id,
        text: partner.name + (latest.text ? ' sent “' + latest.text + '”' : ' sent a photo.'),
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
  const count = pairs.filter(
    (p) => p.match.status === 'pending' && !p.match.accepted.includes(me.id),
  ).length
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
          GiftLoop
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
                {repo.switchUser && (
                  <button
                    onClick={() => {
                      setMenu(false)
                      open({ kind: 'user' })
                    }}
                  >
                    <UsersRound size={17} />
                    Switch demo user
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
    case 'listing':
      return <ListingForm item={panel.item} />
    case 'delete':
      return <DeleteItem item={panel.item!} />
    case 'item':
      return <ItemDetails item={panel.item!} />
    case 'swap':
      return <SwapDetails pair={pairs.find((p) => p.match.id === panel.id)} />
    case 'decline':
    case 'complete':
      return <Decision id={panel.id} complete={panel.kind === 'complete'} />
    case 'profile':
      return <ProfileEdit />
    case 'user':
      return <UserSwitch />
    case 'reset':
      return <ResetDemo />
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
