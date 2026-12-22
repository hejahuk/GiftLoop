import { Banner } from '../plaza/Banner'
import { loopLabel } from '../data/loops'
import { Scanner } from '../components/Scanner'
import { draft } from '../data/drafts'
import { ListingOptions, Specs, Availability } from '../components/ListingOptions'
import { termsFrom } from '../data/terms'
import { repeatedPhoto } from '../data/demoPhotos'
import { demoTrades, EarlierTrades } from '../components/DemoTrades'
import { AngleEditor, ItemSpin, type Angle } from '../components/ItemSpin'
import { GiftMascot } from '../components/GiftMascot'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownWideNarrow,
  ArrowRight,
  ArrowRightLeft,
  Check,
  ChevronDown,
  Ellipsis,
  Eye,
  PackageOpen,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import {
  Choice,
  Confirm,
  Empty,
  ErrorNotice,
  Modal,
  PhotoPicker,
  Picture,
  Select,
  Spinner,
  useAction,
} from '../components/Common'
import { DemoAccounts } from '../components/DemoAccounts'
import { availableSample } from '../data/presenters'
import { categories, conditions, valueBands } from '../data/categories'
import type { Listing } from '../data/types'
import { ExactPicker } from './Explore'
import { needsResponse, stateLabel, swapNames, timeAgo, useApp } from '../state'

type Filter = 'active' | 'reserved' | 'swapped'
const filters: Filter[] = ['active', 'reserved', 'swapped']
const sorts = ['Newest first', 'Oldest first', 'Name A–Z']

function WantedTags({ item, compact = false }: { item: Listing; compact?: boolean }) {
  const { data, open } = useApp()
  const exact = (item.wantedItemIds ?? []).map((id) => data.listings.find((i) => i.id === id))
  const tags = [
    ...exact.map((other, index) => {
      if (!other || (other.status !== 'active' && item.status === 'active'))
        return <span key={index}>Unavailable item</span>
      const retry = data.matches.some(
        (m) =>
          m.itemIds.length === 2 &&
          m.status === 'declined' &&
          m.itemIds.includes(item.id) &&
          m.itemIds.includes(other.id),
      )
      if (compact || item.status !== 'active')
        return (
          <span className="exact-tag" key={other.id}>
            {other.name}
          </span>
        )
      return (
        <button
          key={other.id}
          onClick={() => open({ kind: 'explore', id: other.id, offerId: item.id })}
        >
          <Picture src={other.photo} alt="" className="size-6 object-contain" />
          {other.name}
          {retry ? ' · Request again' : ''}
          <ArrowRight size={14} />
        </button>
      )
    }),
    ...item.wants.map((w) => <span key={w}>{w}</span>),
  ]
  return (
    <div className="tags">
      {compact ? tags.slice(0, 3) : tags}
      {compact && tags.length > 3 && <span>+{tags.length - 3}</span>}
    </div>
  )
}

export function Items() {
  const { go, open, items, detail, pairs, me, data, repo } = useApp()
  const { earlier, grouped } = demoTrades(pairs, data.demoUsername)
  const cards = items.filter((i) => !grouped.has(i.swapId ?? ''))
  const counts = {
    active: items.filter((item) => item.status === 'active').length,
    reserved: cards.filter((item) => item.status === 'reserved').length,
    swapped: items.filter((item) => item.status === 'swapped').length,
  }
  // A bare My Items link should still show listings after the last active item is reserved.
  const firstAvailable = filters.find((id) => counts[id]) ?? 'active'
  const filter = filters.find((id) => id === detail) ?? firstAvailable
  const labels = { ...stateLabel, reserved: data.demoUsername ? 'Arranged' : stateLabel.reserved }
  const [sort, setSort] = useState(sorts[0])
  const [menu, setMenu] = useState('')
  const awaiting = pairs.filter(needsResponse)
  const pending = awaiting.length
  const hasLoop = awaiting.some((p) => !!p.loop)
  const hasRequest = awaiting.some((p) => !p.loop && p.match.requestedBy === p.partner.id)
  const filtered = cards
    .filter((i) => i.status === filter)
    .sort((a, b) =>
      sort === sorts[0]
        ? b.createdAt - a.createdAt
        : sort === sorts[1]
          ? a.createdAt - b.createdAt
          : a.name.localeCompare(b.name),
    )
  const add = (
    <button className="btn add-btn" onClick={() => open({ kind: 'listing' })}>
      <Plus size={21} strokeWidth={2.35} /> Add item
    </button>
  )

  useEffect(() => {
    function outside(e: Event) {
      if (!(e.target as Element).closest('[data-popup]')) setMenu('')
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenu('')
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  const heading = (
    <div className="heading">
      <h1>My Items</h1>
      {add}
    </div>
  )
  if (data.guest && data.demoReady && repo.signInDemo && !items.length) {
    return (
      <>
        {heading}
        <Banner />
        <DemoAccounts welcome />
      </>
    )
  }
  function toggleMenu(id: string) {
    setMenu(menu === id ? '' : id)
  }
  return (
    <>
      {heading}
      <Banner compact={!!items.length} />
      {me.notifyMatches && pending > 0 && filter === 'active' && (
        <section className="match-banner">
          <div className="banner-text">
            <h2>
              {hasLoop
                ? 'You’ve got a loop invite!'
                : hasRequest
                  ? 'Someone wants your item!'
                  : 'You’ve got ' + pending + ' new ' + (pending === 1 ? 'match' : 'matches') + '!'}
            </h2>
            <p>
              {hasLoop
                ? 'See who’s trading and what you’d get.'
                : hasRequest
                  ? 'Review the offer and decide if you’d like to swap.'
                  : (pending === 1 ? 'Someone has' : 'People have') + ' what you’re looking for.'}
            </p>
            <button onClick={() => go('matches')}>
              View matches <ArrowRight size={18} />
            </button>
          </div>
          <svg className="trail" viewBox="0 0 310 150" fill="none" aria-hidden>
            <path
              d="M0 160Q39 90 110 87C189 83 165 18 135 35C101 53 161 122 244 65L309 18"
              stroke="currentColor"
              strokeDasharray="6 8"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <GiftMascot />
        </section>
      )}
      <div className="toolbar item-toolbar">
        <Choice
          choices={filters.map((id) => [id, labels[id], counts[id]])}
          active={filter}
          onChange={(f) => go('items', f)}
        />
        <div data-popup className="relative shrink-0 sort-wrap">
          <button
            className="sort"
            aria-haspopup="true"
            aria-expanded={menu === 'sort'}
            aria-label={'Sort by ' + sort}
            onClick={() => toggleMenu('sort')}
          >
            <ArrowDownWideNarrow size={18} />
            <span>{sort}</span>
            <ChevronDown size={16} />
          </button>
          {menu === 'sort' && (
            <div className="popup">
              {sorts.map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setSort(s)
                    setMenu('')
                  }}
                >
                  {s}
                  {s === sort && <Check className="ml-auto" size={16} />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {filter === 'active' &&
        items
          .filter((i) => i.status === 'paused')
          .map((item) => (
            <div className="panel mb-3 flex justify-between items-center" key={item.id}>
              <span>Paused · {item.name}</span>
              <Availability item={item} />
            </div>
          ))}
      {filtered.length ? (
        <section aria-label={labels[filter] + ' items'} className="items-grid">
          {filtered.map((item) => {
            const swap = item.swapId && pairs.find((pair) => pair.match.id === item.swapId)
            const show = () => {
              setMenu('')
              item.swapId ? open({ kind: 'swap', id: item.swapId }) : open({ kind: 'item', item })
            }
            return (
              <article key={item.id} className="item-card">
                <button
                  className="card-main"
                  style={item.swapId && earlier.has(item.swapId) ? { height: 'auto' } : undefined}
                  onClick={show}
                >
                  <div className="item-image">
                    <Picture src={item.photo} alt="" />
                  </div>
                  <div className="card-info">
                    <div className="item-meta">
                      <span className="condition">
                        {item.mystery ? 'Mystery · ' + item.mystery : item.condition}
                      </span>
                    </div>
                    <h2 className="truncate">{item.name}</h2>
                    {swap ? (
                      <div className="wants-label">
                        <ArrowRightLeft size={16} />
                        {labels[item.status]} with {swapNames(swap)}
                      </div>
                    ) : (
                      <>
                        <div className="wants-label">
                          <ArrowRightLeft size={16} /> Wants
                        </div>
                        <WantedTags item={item} compact />
                      </>
                    )}
                  </div>
                </button>
                {item.swapId && <EarlierTrades trades={earlier.get(item.swapId)} />}
                {item.status === 'active' && (
                  <div className="card-tools" data-popup>
                    <button
                      aria-label={'Options for ' + item.name}
                      aria-haspopup="true"
                      aria-expanded={menu === item.id}
                      className="more-btn"
                      onClick={() => toggleMenu(item.id)}
                    >
                      <Ellipsis size={20} strokeWidth={2.6} />
                    </button>
                    {menu === item.id && (
                      <div className="popup">
                        <button onClick={show}>
                          <Eye size={17} />
                          View details
                        </button>
                        <button
                          onClick={() => {
                            setMenu('')
                            open({ kind: 'listing', item })
                          }}
                        >
                          <Pencil size={17} />
                          Edit item
                        </button>
                        <button
                          className="red"
                          onClick={() => {
                            setMenu('')
                            open({ kind: 'delete', item })
                          }}
                        >
                          <Trash2 size={17} />
                          Delete item
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </section>
      ) : filter === 'active' && items.length > 0 ? (
        <Empty
          icon={PackageOpen}
          title="No active listings"
          action={
            <button className="btn" onClick={() => go('items', firstAvailable)}>
              {counts.reserved
                ? data.demoUsername
                  ? 'View arranged items'
                  : 'View items in progress'
                : 'View swap history'}{' '}
              <ArrowRight size={17} />
            </button>
          }
        >
          {counts.reserved
            ? 'Items leave Active when a swap is arranged. You can still open the exchange details.'
            : 'You’ve swapped all your items. You can still see them in your swap history.'}
        </Empty>
      ) : (
        <Empty
          title={
            filter === 'active'
              ? 'List your first item'
              : filter === 'reserved'
                ? 'No swaps in progress'
                : 'No swaps yet'
          }
          icon={PackageOpen}
          action={
            filter === 'active' ? (
              data.demoUsername ? (
                <button className="btn" onClick={() => open({ kind: 'listing' })}>
                  <Plus size={18} /> Create listing
                </button>
              ) : (
                add
              )
            ) : (
              <button className="btn" onClick={() => go('matches')}>
                See matches
              </button>
            )
          }
        >
          {filter === 'active'
            ? data.demoUsername && !items.length
              ? 'Start with a sample item. You can review the photo and edit any details before posting.'
              : 'Add a photo and choose what you’d like in return. We’ll look for a match.'
            : filter === 'reserved'
              ? 'Once you both accept a swap, your item will appear here.'
              : 'Your completed swaps will appear here.'}
        </Empty>
      )}
    </>
  )
}

export function ItemDetails({ item }: { item: Listing }) {
  const { open, pairs } = useApp()
  const matches = pairs.filter((p) => p.match.itemIds.includes(item.id))
  return (
    <Modal title="Item details">
      <div className="modal-body stack">
        <ItemSpin item={item} />
        <Specs item={item} />
        <Availability item={item} />
        <div>
          <h2>{item.name}</h2>
          <p className="muted text-sm mt-1">
            {item.mystery && 'Mystery · ' + item.mystery + ' · '}
            {item.category} · {item.condition} · Listed {timeAgo(item.createdAt).toLowerCase()}
          </p>
        </div>
        <p className="whitespace-pre-line">{item.description}</p>
        <div>
          <div className="wants-label mb-2">
            <ArrowRightLeft size={16} />
            Wants
          </div>
          <WantedTags item={item} />
        </div>
        {matches.map(({ match, theirs, loop }) => (
          <button
            className="row-link"
            key={match.id}
            onClick={() => open({ kind: 'swap', id: match.id })}
          >
            <Picture src={theirs.photo} className="thumbnail" alt="" />
            {loop ? loopLabel(loop.length) + ' for' : 'Match with'} {theirs.name}
            <ArrowRight size={18} />
          </button>
        ))}
        <div className="actions">
          <button className="btn outline red" onClick={() => open({ kind: 'delete', item })}>
            <Trash2 size={16} /> Delete item
          </button>
          <button className="btn" onClick={() => open({ kind: 'listing', item })}>
            <Pencil size={16} />
            Edit item
          </button>
        </div>
      </div>
    </Modal>
  )
}

export function DeleteItem({ item }: { item: Listing }) {
  const { repo, open, toast } = useApp()
  return (
    <Confirm
      title="Delete item?"
      label="Delete item"
      danger
      onConfirm={async () => {
        await repo.deleteListing(item.id)
        open(null)
        toast('Item deleted')
      }}
    >
      Deleting <strong>{item.name}</strong> also closes its pending matches. This can’t be undone.
    </Confirm>
  )
}

export function ListingForm({
  item,
  boxTarget,
  wantedId,
  returnToOffer,
}: {
  item?: Listing
  boxTarget?: Listing
  wantedId?: string
  returnToOffer?: string
}) {
  const { repo, go, toast, pairs, data, items, open } = useApp()
  const returnToRoom = returnToOffer ? () => open({ kind: 'counter', id: returnToOffer }) : undefined
  const [sample] = useState(() =>
    !item && !boxTarget && !wantedId && !returnToOffer
      ? availableSample(data.demoUsername, items)
      : undefined,
  )
  const { busy, run, error, setError } = useAction()
  const [mystery, box] = useState(!!item?.mystery || !!boxTarget)
  const [scanKey, setScanKey] = useState(0)
  const [angles, setAngles] = useState<Angle[]>(item?.angles ?? [])
  const [processing, processAngles] = useState(false)
  const [file, setFile] = useState<Blob | null>(null)
  const [wants, setWants] = useState<string[]>(
    item?.wants ?? (boxTarget ? [boxTarget.category] : sample ? [...sample.wants] : []),
  )
  const [wantedItemIds, setWantedItemIds] = useState(
    item?.wantedItemIds ?? (wantedId ? [wantedId] : []),
  )
  const formRef = useRef<HTMLFormElement>(null)
  const [draftNote, setDraftNote] = useState('')
  const allowDraft =
    !item && !mystery && !wantedId && !returnToOffer && !data.demoUsername && !boxTarget
  const persist = !repo.switchUser && !data.guest
  async function manageDraft(action: 'save' | 'restore' | 'discard') {
    const form = formRef.current!
    if (action === 'save') {
      const fields = [...new FormData(form)].filter(
        (pair): pair is [string, string] => typeof pair[1] === 'string',
      )
      await draft(data.uid, persist, { fields, photo: file, angles, wants, targets: wantedItemIds })
      setDraftNote(persist ? 'Saved on this device.' : 'Saved until this tab reloads.')
    } else if (action === 'discard') {
      await draft(data.uid, persist, null)
      setDraftNote('Draft discarded.')
    } else {
      const saved = await draft(data.uid, persist)
      if (!saved) throw Error('No draft saved for this account.')
      for (const field of form.elements) {
        if (
          !(
            field instanceof HTMLInputElement ||
            field instanceof HTMLTextAreaElement ||
            field instanceof HTMLSelectElement
          ) ||
          !field.name
        )
          continue
        const values = saved.fields.filter(([k]) => k === field.name).map(([, v]) => v)
        if (field instanceof HTMLInputElement && field.type === 'checkbox')
          field.checked = !!values.length
        else if (field instanceof HTMLSelectElement && field.multiple) {
          for (const option of field.options) option.selected = values.includes(option.value)
        } else field.value = values[0] ?? ''
      }
      setFile(saved.photo)
      setAngles(saved.angles)
      setWants(saved.wants)
      setWantedItemIds(saved.targets)
      setDraftNote('Draft restored.')
    }
  }
  const submitLock = useRef(false)
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!file && !item?.photo && !sample) return setError('Please add a photo of your item.')
    if (!wants.length && !wantedItemIds.length) return setError('Choose at least one wanted item.')
    if (
      wantedItemIds.some(
        (id) => !data.listings.some((other) => other.id === id && other.status === 'active'),
      )
    )
      return setError('Remove unavailable items or choose another listing.')
    if (!item && !mystery && !data.demoUsername && wants.length + wantedItemIds.length < 3)
      return setError('Choose at least three different items or categories.')
    if (processing || submitLock.current) return
    const values = new FormData(e.currentTarget)
    const field = (key: string) => String(values.get(key) ?? '').trim()
    if (!field('name')) return setError('Enter an item name.')
    void run(async () => {
      submitLock.current = true
      try {
        const terms = mystery ? undefined : termsFrom(values)
        if (terms?.avoid?.some((c) => wants.includes(c)))
          throw Error('Remove wanted categories from your exclusions.')
        let upload = file
        if (!upload && sample) {
          const response = await fetch(sample.photo)
          if (!response.ok)
            throw new Error('Couldn’t load the sample photo. Choose another photo or try again.')
          upload = await response.blob()
        }
        if (data.demoUsername && !mystery) {
          const others = items.filter(
            (i) =>
              i.id !== item?.id &&
              !i.mystery &&
              i.status !== 'swapped' &&
              i.category === field('category'),
          )
          const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
          if (
            others.some((i) => normalize(i.name) === normalize(field('name'))) ||
            (upload && (await repeatedPhoto(upload, others)))
          ) {
            throw new Error(
              'This demo item is already active or arranged. Choose a different item or edit the existing listing.',
            )
          }
        }
        const photo = upload ? await repo.upload(upload, mystery ? 'mystery' : 'items') : item!.photo
        const uploaded: string[] = []
        for (const angle of mystery ? [] : angles)
          uploaded.push(typeof angle === 'string' ? angle : await repo.upload(angle, 'items'))
        await repo.saveListing(
          {
            name: field('name'),
            terms,
            revision: item?.revision ?? (item ? 1 : undefined),
            description: field('description'),
            category: field('category'),
            condition: field('condition'),
            wants,
            wantedItemIds,
            angles: uploaded,
            mystery: mystery ? field('band') : null,
            photo,
          },
          item?.id,
        )
        if (allowDraft && draftNote) await draft(data.uid, persist, null).catch(() => {})
        if (returnToRoom) returnToRoom()
        else go('items')
        const added = wantedItemIds.filter((id) => !item?.wantedItemIds?.includes(id)).length
        toast(
          added
            ? (added === 1 ? 'Request sent.' : added + ' requests sent.') +
                ' Check Matches for updates.'
            : item
              ? 'Changes saved'
              : 'Item listed',
        )
      } finally {
        submitLock.current = false
      }
    })
  }
  return (
    <Modal title={item ? 'Edit item' : 'Add item'} busy={busy} onClose={returnToRoom}>
      <form ref={formRef} className="modal-body stack" onSubmit={submit}>
        {allowDraft && (
          <details className="access">
            <summary>Listing draft</summary>
            <p className="muted text-sm">
              {persist
                ? 'One draft for this account stays on this device until discarded or posted.'
                : 'This draft lasts until you reload.'}{' '}
              Restoring replaces this form.
            </p>
            <div className="flex gap-3 flex-wrap mt-2">
              {(['save', 'restore', 'discard'] as const).map((action) => (
                <button
                  key={action}
                  className="btn small outline"
                  disabled={busy || processing}
                  type="button"
                  onClick={() => run(() => manageDraft(action))}
                >
                  {action[0].toUpperCase() + action.slice(1)} draft
                </button>
              ))}
            </div>
            <p role="status">{draftNote}</p>
          </details>
        )}
        {data.guest && (
          <p className="notice">
            Guest access ends on refresh. Sign in with Google from Profile before posting to keep access
            to your listing.
          </p>
        )}
        {data.demoUsername && (
          <p className="notice">
            {sample && 'This sample is ready to edit. '}Only use photos and details you can share with
            everyone in the demo.
          </p>
        )}
        {!item && !wantedId && !returnToOffer && (
          <div className="discovery-tabs trade-modes">
            <button type="button" aria-pressed={!mystery} onClick={() => box(false)}>
              Regular item
            </button>
            <button
              type="button"
              aria-pressed={mystery}
              disabled={processing}
              onClick={() => {
                box(true)
                setWantedItemIds([])
              }}
            >
              Mystery Box
            </button>
          </div>
        )}
        {mystery && (
          <div className="box-info">
            <p>
              Only the category, condition, value range and wants are public. Your partner can reveal
              the contents after the swap. Choose a safe item and mention any hazards in chat.
            </p>
            <label className="field">
              Estimated value
              <Select name="band" required defaultValue={item?.mystery ?? boxTarget?.mystery ?? ''}>
                <option disabled value="">
                  Select a range
                </option>
                {valueBands.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </Select>
            </label>
            <p>Estimates are in Singapore dollars. No payment is involved.</p>
          </div>
        )}
        <PhotoPicker
          photo={file}
          setPhoto={(f) => {
            setFile(f)
            setScanKey((k) => k + 1)
          }}
          original={item?.photo ?? sample?.photo}
        />
        {file && !mystery && (
          <Scanner
            key={scanKey}
            file={file}
            add={(values) => setWants([...new Set([...wants, ...values])].slice(0, 64))}
          />
        )}
        {!mystery && <AngleEditor angles={angles} change={setAngles} processing={processAngles} />}
        <label className="field">
          Item name
          <input
            name="name"
            required
            maxLength={100}
            placeholder="e.g. Insulated water bottle"
            defaultValue={item?.name ?? sample?.title}
          />
        </label>
        <div className="form-grid">
          <label className="field">
            Category
            <Select
              name="category"
              required
              defaultValue={item?.category ?? boxTarget?.wants[0] ?? sample?.category ?? ''}
            >
              <option disabled value="">
                Select
              </option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </label>
          <label className="field">
            Condition
            <Select name="condition" required defaultValue={item?.condition ?? sample?.condition ?? ''}>
              <option disabled value="">
                Select
              </option>
              {conditions.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </label>
        </div>
        <label className="field">
          Description
          <textarea
            name="description"
            maxLength={3000}
            rows={3}
            defaultValue={item?.description ?? sample?.description}
            placeholder="Size, color, wear and anything else worth knowing"
          />
        </label>
        <div>
          <label className="field">
            Wanted items
            <Select
              value=""
              onChange={(e) => setWants([...wants, e.target.value])}
              disabled={wants.length === categories.length}
            >
              <option value="" disabled>
                {wants.length ? 'Add another item' : 'Choose what you’d like in return'}
              </option>
              {categories
                .filter((c) => !wants.includes(c))
                .map((c) => (
                  <option key={c}>{c}</option>
                ))}
            </Select>
          </label>
          <p className="text-sm muted mt-2">
            {mystery
              ? 'We’ll match boxes when both categories fit and the value ranges are the same.'
              : 'Pick three or more items or categories. Put your favourites first.'}
          </p>
          {wants.length > 0 && (
            <div className="tags mt-3">
              {wants.map((w, i) => (
                <span key={w}>
                  {i > 0 && (
                    <button
                      type="button"
                      aria-label={'Move ' + w + ' up'}
                      onClick={() => {
                        const next = [...wants]
                        next.splice(i, 1)
                        next.splice(i - 1, 0, w)
                        setWants(next)
                      }}
                    >
                      ↑
                    </button>
                  )}
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWants(wants.filter((v) => v !== w))}
                    aria-label={'Remove ' + w}
                  >
                    {i + 1}. {w} <X size={14} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
        {!mystery && <ListingOptions item={item} />}
        {!mystery && <ExactPicker ids={wantedItemIds} setIds={setWantedItemIds} />}
        {item && pairs.some((pair) => pair.match.itemIds.includes(item.id)) && (
          <p className="notice">
            Saving changes checks for matches again and resets previous approvals.
          </p>
        )}
        <ErrorNotice error={error} />
        <button type="submit" className="btn w-full" disabled={busy || processing}>
          {busy && <Spinner />}
          {item ? 'Save changes' : mystery ? 'List mystery box' : 'List item'}
        </button>
      </form>
    </Modal>
  )
}
