import { loopLabel } from '../data/loops'
import { Safety } from '../components/Privacy'
import { ArrowLeft, CalendarDays, CheckCheck, ImagePlus, MessageCircle, Send, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  Avatar,
  compressPhoto,
  Empty,
  ErrorNotice,
  Modal,
  Picture,
  Spinner,
  useAction,
  usePreview,
} from '../components/Common'
import { firstName, swapNames, type Pair, timeAgo, useApp } from '../state'

export function Chats() {
  const { detail, pairs, data, go, seen, me } = useApp()
  const threads = pairs
    .map((pair) => ({ pair, last: data.messages.filter((m) => m.matchId === pair.match.id).at(-1) }))
    .filter(({ pair, last }) => last || pair.match.status !== 'completed')
    .sort(
      (a, b) =>
        (b.last?.createdAt ?? b.pair.match.updatedAt) - (a.last?.createdAt ?? a.pair.match.updatedAt),
    )
  const current = pairs.find((p) => p.match.id === detail)
  if (current) return <Conversation pair={current} key={detail} />
  return (
    <div className="narrow">
      <div className="heading">
        <h1>Chats</h1>
      </div>
      {detail && <p className="notice mb-4">This conversation is no longer available.</p>}
      {threads.length ? (
        <div className="thread-list">
          {threads.map(({ pair, last }) => {
            const { match, partner, mine, theirs } = pair
            const unread =
              last &&
              me.notifyMessages &&
              last.senderId !== me.id &&
              last.createdAt > (seen[match.id] ?? 0)
            return (
              <button className="thread" key={match.id} onClick={() => go('chats', match.id)}>
                <Avatar person={partner} size={48} />
                <span className="grow min-w-0">
                  <strong className="flex items-center gap-2">
                    <span className="truncate">{swapNames(pair)}</span>
                    {unread && <i className="dot" />}
                  </strong>
                  <span className="block text-sm truncate text-[var(--green)]">
                    {pair.bundle
                      ? 'Bundle · ' + match.itemIds.length + ' items'
                      : pair.loop
                        ? loopLabel(pair.loop.length) + ' · ' + theirs.name
                        : mine.name + ' ↔ ' + theirs.name}
                  </span>
                  <span className={'block truncate text-sm ' + (unread ? 'font-bold' : 'muted')}>
                    {last
                      ? (last.senderId === me.id ? 'You: ' : '') + (last.text || 'Photo')
                      : 'Say hello'}
                  </span>
                </span>
                <span className="text-xs muted shrink-0">
                  {match.status === 'completed'
                    ? 'Completed'
                    : timeAgo(last?.createdAt ?? match.updatedAt)}
                </span>
              </button>
            )
          })}
        </div>
      ) : (
        <Empty
          icon={MessageCircle}
          title="No chats yet"
          action={
            <button className="btn" onClick={() => go('matches')}>
              View matches
            </button>
          }
        >
          Once you match with someone, you can message them here.
        </Empty>
      )}
    </div>
  )
}

function Conversation({ pair }: { pair: Pair }) {
  const { open, data, repo, me, go, markRead } = useApp()
  const { match, mine, theirs, partner } = pair
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [planning, setPlanning] = useState(false)
  const preview = usePreview(photo)
  const input = useRef<HTMLInputElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const { busy, error, run } = useAction()
  const messages = data.messages.filter((m) => m.matchId === match.id)
  const last = messages.at(-1)?.id
  const done = match.status === 'completed'
  useEffect(() => {
    const box = log.current!
    box.scrollTop = box.scrollHeight
    markRead([match.id])
  }, [last, match.id])

  function send(content: string) {
    if ((!content.trim() && !photo) || busy) return
    void run(async () => {
      const src = photo ? await repo.upload(photo, 'chats', match.id) : ''
      await repo.sendMessage(match.id, content, src)
      setText('')
      setPhoto(null)
      setPlanning(false)
    })
  }
  return (
    <section className="conversation narrow">
      <header className="flex items-center gap-2 p-3 sm:p-5">
        <button className="icon-btn" aria-label="Back to chats" onClick={() => go('chats')}>
          <ArrowLeft size={22} />
        </button>
        <Avatar person={partner} size={38} />
        <div className="min-w-0 grow">
          <h3 className="truncate">{swapNames(pair)}</h3>
          <p className="text-xs muted truncate">
            {pair.bundle
              ? 'Bundle · ' + match.itemIds.length + ' items'
              : pair.loop
                ? loopLabel(pair.loop.length) + ' · ' + theirs.name
                : mine.name + ' ↔ ' + theirs.name}
          </p>
        </div>
        <button className="btn small outline" onClick={() => open({ kind: 'swap', id: match.id })}>
          View swap
        </button>
      </header>
      <div className="messages" ref={log} role="log">
        <div className="chat-hint">
          Arrange a meetup in a public place. Keep personal details private.
        </div>
        {!messages.length && (
          <p className="text-sm muted text-center my-6">
            Send a message to {pair.loop ? 'the group' : firstName(partner)} to start the conversation.
          </p>
        )}
        {messages.map((m) => (
          <div key={m.id} className={'bubble ' + (m.senderId === me.id ? 'outgoing' : '')}>
            {pair.loop && m.senderId !== me.id && (
              <strong className="block text-xs mb-1 text-[var(--green)]">
                {data.profiles.find((p) => p.id === m.senderId)?.name}
              </strong>
            )}
            {m.photo && (
              <button
                className="block"
                onClick={() => open({ kind: 'photo', url: m.photo })}
                aria-label="Open photo"
              >
                <Picture src={m.photo} alt="Shared photo" className="chat-image" />
              </button>
            )}
            {m.text && <p className="whitespace-pre-wrap">{m.text}</p>}
            <time>
              {new Date(m.createdAt).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </time>
            {m.senderId !== me.id && <Safety target={m.senderId} message={m.id} />}
          </div>
        ))}
      </div>
      {error && !planning && <ErrorNotice error={error} />}
      {done ? (
        <div className="notice flex gap-2 m-3">
          <CheckCheck />
          Swap completed · Chat closed
        </div>
      ) : (
        <>
          {preview && (
            <div className="p-3 pb-0 flex gap-1">
              <img src={preview} className="thumbnail" alt="Photo attachment" />
              <button className="icon-btn" aria-label="Remove photo" onClick={() => setPhoto(null)}>
                <X size={18} />
              </button>
            </div>
          )}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault()
              send(text)
            }}
          >
            <input
              type="file"
              ref={input}
              hidden
              accept="image/*"
              aria-label="Choose chat photo"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void run(async () => setPhoto(await compressPhoto(file)))
              }}
            />
            <button
              disabled={busy}
              className="icon-btn"
              type="button"
              title="Send a photo"
              aria-label="Attach photo"
              onClick={() => input.current?.click()}
            >
              <ImagePlus size={22} />
            </button>
            <button
              disabled={busy}
              className="icon-btn"
              type="button"
              title="Arrange a meetup"
              aria-label="Arrange a meetup"
              onClick={() => setPlanning(true)}
            >
              <CalendarDays size={21} />
            </button>
            <input
              type="text"
              aria-label="Message"
              value={text}
              maxLength={4000}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write a message…"
              disabled={busy}
            />
            <button
              className="send"
              aria-label="Send message"
              disabled={busy || (!text.trim() && !photo)}
            >
              {busy ? <Spinner /> : <Send size={18} />}
            </button>
          </form>
        </>
      )}
      {planning && (
        <Meetup onClose={() => setPlanning(false)} onSend={send} busy={busy} error={error} />
      )}
    </section>
  )
}

function Meetup({
  onClose,
  onSend,
  busy,
  error,
}: {
  onClose: () => void
  onSend: (text: string) => void
  busy: boolean
  error: string
}) {
  const now = new Date()
  const min = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  return (
    <Modal title="Arrange a meetup" onClose={onClose} busy={busy}>
      <form
        className="stack modal-body"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          const date = new Date(String(form.get('date')))
          onSend(
            'How about meeting at ' +
              String(form.get('place')).trim() +
              ' on ' +
              date.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' }) +
              '?',
          )
        }}
      >
        <label className="field">
          Public meeting place
          <input
            required
            pattern=".*\S.*"
            maxLength={150}
            name="place"
            placeholder="e.g. Central Library entrance"
          />
        </label>
        <label className="field">
          Date and time
          <input type="datetime-local" min={min} required name="date" />
        </label>
        <ErrorNotice error={error} />
        <button className="btn" disabled={busy}>
          {busy ? <Spinner /> : <CalendarDays size={18} />}Send proposal
        </button>
      </form>
    </Modal>
  )
}
