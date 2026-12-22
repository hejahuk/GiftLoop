import { useState } from 'react'
import { Box, Camera, Check, Gift } from 'lucide-react'
import { useApp } from '../state'
import { categories, conditions } from '../data/categories'
import { PhotoPicker, Picture, ErrorNotice, useAction } from '../components/Common'
import type { Stand } from './model'
import type { Room } from './room'

async function thumbnail(photo: Blob) {
  const frame = await createImageBitmap(photo)
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 480 / Math.max(frame.width, frame.height))
    canvas.width = Math.max(1, Math.round(frame.width * scale))
    canvas.height = Math.max(1, Math.round(frame.height * scale))
    canvas.getContext('2d')!.drawImage(frame, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.86, 0.68, 0.5, 0.32]) {
      const encoded = canvas.toDataURL('image/jpeg', quality)
      if (encoded.length < 89000) return encoded
    }
    throw new Error('Choose a smaller photo.')
  } finally {
    frame.close()
  }
}

export function Specs({ gift }: { gift: Stand }) {
  const facts = [gift.category, gift.condition, gift.brand, gift.colour, gift.size].filter(Boolean)
  return (
    <>
      {facts.length > 0 && (
        <div className="gift-facts">
          {facts.map((fact, i) => (
            <span key={i}>{fact}</span>
          ))}
        </div>
      )}
      {gift.description && <p className="gift-story">{gift.description}</p>}
      {gift.wanted?.length ? <p className="text-sm">Looking for {gift.wanted.join(' · ')}</p> : null}
    </>
  )
}
export function Offering({
  self,
  busy,
  save,
}: {
  self: Stand
  busy: boolean
  save: (args: object) => Promise<void>
}) {
  const { items } = useApp()
  const listings = items.filter(
    (i) =>
      i.status === 'active' &&
      !i.mystery &&
      !i.sealed &&
      (!i.terms?.expires || i.terms.expires > Date.now()),
  )
  const [editing, setEditing] = useState(!self.gift)
  const [gift, setGift] = useState(self.listing ? '' : self.gift)
  const [id, setId] = useState(self.listing || '')
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [keep, setKeep] = useState(!!self.image)
  const [source, setSource] = useState(!!self.listing || (!self.gift && !!listings.length))
  const { run, busy: preparing, error } = useAction()
  const active = listings.find((i) => i.id === id)
  const disabled = busy || preparing
  if (!editing)
    return (
      <div className="saved-gift">
        <div className="room-row">
          {self.photo && <Picture src={self.photo} alt={self.gift} />}
          <span>
            <small>Your gift</small>
            <b>{self.gift}</b>
          </span>
          <button className="back-link" onClick={() => setEditing(true)}>
            Edit
          </button>
        </div>
        <Specs gift={self} />
      </div>
    )
  return (
    <form
      className="offer-form"
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        void run(async () => {
          if (source && active) await save({ listing: active.id, version: active.revision ?? 1 })
          else if (!source)
            await save({
              gift: gift.trim(),
              description: form.get('description'),
              condition: form.get('condition'),
              category: form.get('category'),
              brand: form.get('brand'),
              image: photo ? await thumbnail(photo) : keep ? 'keep' : '',
            })
        })
      }}
    >
      <h2>{self.gift ? 'Edit your gift' : 'Bring a gift'}</h2>
      {listings.length > 0 && (
        <div className="segmented room-scope">
          <button type="button" aria-pressed={source} onClick={() => setSource(true)}>
            <Box size={16} />
            My items
          </button>
          <button type="button" aria-pressed={!source} onClick={() => setSource(false)}>
            <Camera size={16} />
            Room only
          </button>
        </div>
      )}
      {source ? (
        <>
          <label>
            Choose an active listing
            <select value={id} onChange={(e) => setId(e.target.value)} required>
              <option value="">Select an item</option>
              {listings.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          {active && (
            <div className="offer-preview">
              <Picture src={active.photo} alt={active.name} />
              <div>
                <strong>{active.name}</strong>
                <p>
                  {active.category} · {active.condition}
                </p>
                <p>{active.description}</p>
              </div>
            </div>
          )}
          <p className="text-sm">
            People in this room can see the listing, its photo and your wanted categories. Reserving
            requires a separate agreement after the exchange.
          </p>
        </>
      ) : (
        <>
          <label>
            What are you bringing?
            <input
              value={gift}
              placeholder="e.g. A film camera"
              maxLength={60}
              required
              onChange={(e) => setGift(e.target.value)}
            />
          </label>
          <PhotoPicker photo={photo} setPhoto={setPhoto} original={keep ? self.photo : undefined} />
          {(photo || keep) && (
            <button
              type="button"
              className="back-link"
              onClick={() => {
                setPhoto(null)
                setKeep(false)
              }}
            >
              Remove photo
            </button>
          )}
          <div className="live-fields">
            <label>
              Category
              <select name="category" defaultValue={self.listing ? '' : self.category}>
                <option value="">Select category</option>
                {[...categories, 'Other'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Condition
              <select name="condition" defaultValue={self.listing ? '' : self.condition}>
                <option value="">Select condition</option>
                {conditions.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Brand or model
            <input
              name="brand"
              maxLength={60}
              defaultValue={self.listing ? '' : self.brand}
              placeholder="Optional"
            />
          </label>
          <label>
            Gift details
            <textarea
              name="description"
              rows={3}
              maxLength={1000}
              defaultValue={self.listing ? '' : self.description}
              placeholder="Size, color, included accessories or signs of wear"
            />
          </label>
          <p className="text-sm">
            Only this room sees your offer. Leave out contact and address details.
          </p>
        </>
      )}
      {self.gift && <p className="text-sm">Edits clear picks for this gift and reset confirmations.</p>}
      <ErrorNotice error={error} />
      <div className="flex flex-wrap gap-2">
        <button disabled={disabled || (source ? !active : !gift.trim())} className="btn small">
          <Gift size={16} />
          {self.gift ? 'Update gift' : 'Add gift'}
        </button>
        {self.gift && (
          <>
            <button
              type="button"
              className="btn small outline"
              disabled={disabled}
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="back-link red"
              disabled={disabled}
              onClick={() => {
                if (window.confirm('Withdraw your gift and reset confirmations?'))
                  void save({ gift: '' })
              }}
            >
              Withdraw
            </button>
          </>
        )}
      </div>
    </form>
  )
}

export function Reservation({
  room,
  busy,
  agree,
}: {
  room: Room
  busy: boolean
  agree: (vote: boolean) => void
}) {
  const { go } = useApp()
  const ring: Stand[] = []
  let seat = room.me
  do {
    const participant = room.people.find((p) => p.id === seat)
    if (!participant?.listing || ring.includes(participant)) return null
    ring.push(participant)
    seat = room.from[seat]
  } while (seat !== room.me)
  const self = ring[0]
  if (self.trade)
    return (
      <div className="live-panel">
        <h2>
          <Check />
          Listings reserved
        </h2>
        <p>Open the chat to arrange a meetup and record each physical handover.</p>
        <button className="btn" onClick={() => go('chats', self.trade)}>
          Open swap chat
        </button>
      </div>
    )
  return (
    <section className="live-panel">
      <h2>Arrange a real handover</h2>
      <p>
        Reserve <b>{self.gift}</b> for <b>{ring[ring.length - 1].name}</b> and receive{' '}
        <b>{ring[1]?.gift}</b> from <b>{ring[1]?.name}</b>.
      </p>
      <p className="text-sm">
        When all {ring.length} owners agree, these listings become reserved. Your marketplace profiles
        will be visible to each other in a swap chat. Receipt still needs separate confirmation.
      </p>
      <strong>
        {ring.filter((p) => p.arrange).length} of {ring.length} agreed
      </strong>
      <button className="btn" disabled={busy} onClick={() => agree(!self.arrange)}>
        {self.arrange ? 'Withdraw agreement' : 'Agree to reserve my item'}
      </button>
    </section>
  )
}

export function SharePhoto({ enabled, change }: { enabled: boolean; change: (next: boolean) => void }) {
  const { me } = useApp()
  if (!me.photo) return null
  return (
    <label className="share-photo">
      <input type="checkbox" checked={enabled} onChange={(e) => change(e.target.checked)} />
      <Picture src={me.photo} alt="" />
      Show my profile photo in this room
    </label>
  )
}
