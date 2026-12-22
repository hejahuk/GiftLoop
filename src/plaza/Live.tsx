import { useEffect, useState } from 'react'
import { ChevronLeft, DoorOpen, KeyRound, Lock, Radio, UsersRound } from 'lucide-react'
import { useApp, readableError } from '../state'
import { useAction, ErrorNotice } from '../components/Common'
import { SharePhoto } from './Offer'
import { Presentation } from './Presentation'
import { themes, type Theme } from './model'
import type { Plaza, Summary } from './room'
import { Session } from './Session'
import './live.css'

export default function Live() {
  const { detail, go, repo, data } = useApp()
  if (detail === 'show') return <Presentation />
  const api = !data.demoUsername && repo.plaza
  const code = detail.toUpperCase()
  if (api && /^[A-F0-9]{8}$/.test(code)) return <Session key={code} api={api} code={code} />
  return (
    <>
      <div className="heading">
        <h1>Live rooms</h1>
        {api && (
          <button className="btn outline small" onClick={() => go('items')}>
            My Items
          </button>
        )}
      </div>
      {!api ? (
        <section className="live-panel">
          <h2>{data.demoUsername ? 'Live rooms use your own identity' : 'You’re in the local demo'}</h2>
          <p>
            {data.demoUsername
              ? 'Open an invitation in a guest window or sign out of the shared demo profile to participate.'
              : 'Open the hosted app to play across devices. This local walkthrough works with sample gifts.'}
          </p>
          {data.demoUsername ? (
            <button className="btn" onClick={() => go('profile')}>
              Go to Profile
            </button>
          ) : (
            <button className="btn" onClick={() => go('live', 'show')}>
              Open 3D walkthrough
            </button>
          )}
        </section>
      ) : (
        <Lobby api={api} />
      )}
    </>
  )
}

function Lobby({ api }: { api: Plaza }) {
  const { me, data, go, detail } = useApp()
  const [title, setTitle] = useState('')
  const [name, setName] = useState(data.guest ? '' : me.name.slice(0, 24))
  const [sharePhoto, setShare] = useState(false)
  const [listed, setListed] = useState(false)
  const [capacity, setCapacity] = useState(8)
  const [theme, setTheme] = useState<Theme>('plaza')
  const [code, setCode] = useState(detail === 'join' ? '' : detail.toUpperCase().slice(0, 8))
  useEffect(() => {
    if (detail === 'join') document.getElementById('village-room-code')?.focus()
  }, [detail])
  const [rooms, setRooms] = useState<Summary[]>([])
  const [failure, setFailure] = useState('')
  const { busy, error, run } = useAction()
  useEffect(() => {
    let live = true
    async function update() {
      if (document.hidden) return
      try {
        const results = await api.list()
        if (live) {
          setRooms(results)
          setFailure('')
        }
      } catch (e) {
        if (live) setFailure(readableError(e))
      }
    }
    void update()
    const id = setInterval(update, 15000)
    window.addEventListener('online', update)
    return () => {
      live = false
      clearInterval(id)
      window.removeEventListener('online', update)
    }
  }, [api])
  return (
    <div className="lobby-grid">
      <form
        className="live-panel create-room"
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            const result = await api.request('create', {
              title,
              name,
              theme,
              listed,
              capacity,
              sharePhoto,
            })
            if ('code' in result) go('live', result.code)
          })
        }}
      >
        <div className="create-heading">
          <div>
            <div className="eyebrow">
              <Radio size={17} />
              Host a swap
            </div>
            <h2>Create a room</h2>
          </div>
          <img src="/village.webp" alt="" />
        </div>
        <p>
          Host a walkable 3D village. Invite up to seven other people to meet at the stalls and exchange
          gifts.
        </p>
        <label>
          Room name
          <input
            placeholder="Friday gift swap"
            value={title}
            required
            maxLength={48}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Your display name
          <input
            autoComplete="nickname"
            placeholder="Nickname"
            value={name}
            required
            maxLength={24}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <SharePhoto enabled={sharePhoto} change={setShare} />
        <div className="live-fields">
          <label>
            Setting
            <select value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
              {Object.entries(themes).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            People, including host
            <select value={capacity} onChange={(e) => setCapacity(Number(e.target.value))}>
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="segmented room-scope">
          <button type="button" aria-pressed={!listed} onClick={() => setListed(false)}>
            <Lock size={16} />
            Invite only
          </button>
          <button type="button" aria-pressed={listed} onClick={() => setListed(true)}>
            <UsersRound size={16} />
            Public
          </button>
        </div>
        <p className="text-sm">
          {listed
            ? 'Anyone in the lobby can find and join this room.'
            : 'Anyone with the link, code or QR can join.'}{' '}
          Rooms last four hours. Use nicknames and keep personal details out of room names and offers.
        </p>
        <ErrorNotice error={error} />
        <button className="btn" disabled={busy || !name.trim() || !title.trim()}>
          Create room
        </button>
      </form>
      <div className="lobby-side">
        <form
          className="live-panel enter-room"
          onSubmit={(e) => {
            e.preventDefault()
            go('live', code)
          }}
        >
          <h2>
            <KeyRound size={22} />
            Join with a code
          </h2>
          <p>Scan the host’s QR code with your phone camera or enter the eight characters here.</p>
          <div className="join-line">
            <input
              id="village-room-code"
              aria-label="Room code"
              autoComplete="off"
              placeholder="A1B2C3D4"
              maxLength={8}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-F0-9]/g, ''))}
            />
            <button className="btn" disabled={code.length !== 8}>
              Join
            </button>
          </div>
        </form>
        <section className="live-panel">
          <h2>
            <DoorOpen size={22} />
            Your rooms & open villages
          </h2>
          {failure ? (
            <ErrorNotice error={failure} />
          ) : rooms.length ? (
            rooms.map((room) => (
              <button
                className="room-row"
                key={room.code}
                disabled={!room.joined && room.total >= room.capacity}
                onClick={() => go('live', room.code)}
              >
                <span>
                  <b>{room.title}</b>
                  <small>
                    {room.joined ? 'Return to room' : 'Join room'} · {themes[room.theme]}
                    {!room.listed ? ' · Private' : ''}
                  </small>
                </span>
                <b>
                  {room.total}/{room.capacity}
                </b>
              </button>
            ))
          ) : (
            <p>No open rooms yet. Create a room and share the invite with friends.</p>
          )}
        </section>
        <button className="back-link" onClick={() => go('items')}>
          <ChevronLeft size={17} />
          My Items
        </button>
      </div>
    </div>
  )
}
