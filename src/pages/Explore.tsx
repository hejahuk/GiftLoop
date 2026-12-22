import { useState } from 'react'
import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  MapPin,
  Plus,
  Search,
  X,
} from 'lucide-react'
import {
  Avatar,
  Empty,
  ErrorNotice,
  Modal,
  Picture,
  Select,
  Spinner,
  useAction,
} from '../components/Common'
import { sameCity } from '../data/matching'
import type { Listing, Snapshot } from '../data/types'
import { firstName, timeAgo, useApp } from '../state'

function catalog(data: Snapshot) {
  const owners = new Map(data.profiles.map((p) => [p.id, p]))
  return data.listings
    .filter((item) => item.ownerId !== data.uid && item.status === 'active' && owners.has(item.ownerId))
    .map((item) => ({ item, owner: owners.get(item.ownerId)! }))
    .sort((a, b) => b.item.createdAt - a.item.createdAt)
}

function search(entries: ReturnType<typeof catalog>, query: string) {
  const term = query.trim().toLowerCase()
  if (!term) return entries
  return entries.filter(({ item, owner }) =>
    [item.name, item.category, owner.name, owner.location].some((text) =>
      text.toLowerCase().includes(term),
    ),
  )
}

function SearchItems({ query, setQuery }: { query: string; setQuery: (value: string) => void }) {
  return (
    <label className="search-items">
      <Search size={19} />
      <input
        type="search"
        placeholder="Search items"
        aria-label="Search items"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault()
        }}
      />
    </label>
  )
}

export function Explore() {
  const { data, me, pairs, open } = useApp()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [local, setLocal] = useState(false)
  const all = catalog(data)
  const categories = new Set(all.map(({ item }) => item.category))
  if (category) categories.add(category)
  const results = search(all, query).filter(
    ({ item, owner }) =>
      (!category || item.category === category) && (!local || sameCity(me.location, owner.location)),
  )
  const requests = new Set(
    pairs.filter((p) => !p.loop && p.match.requestedBy === me.id).map((p) => p.theirs.id),
  )
  return (
    <>
      <div className="heading">
        <h1>Explore</h1>
        <button
          className={'btn small ' + (local ? '' : 'outline')}
          aria-pressed={local}
          onClick={() => setLocal(!local)}
        >
          <MapPin size={16} /> Same city
        </button>
      </div>
      <div className="explore-tools">
        <SearchItems query={query} setQuery={setQuery} />
        <div className="field">
          <Select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {[...categories].sort().map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </div>
      </div>
      {local && !me.location ? (
        <Empty
          icon={MapPin}
          title="Where are you based?"
          action={
            <button className="btn" onClick={() => open({ kind: 'profile' })}>
              Edit profile
            </button>
          }
        >
          Add your city to find nearby listings.
        </Empty>
      ) : !all.length ? (
        <Empty icon={Compass} title="No other listings yet">
          Items from other people will appear here as soon as they list them.
        </Empty>
      ) : !results.length ? (
        <Empty
          icon={Search}
          title="No items found"
          action={
            <button
              className="btn outline"
              onClick={() => {
                setCategory('')
                setQuery('')
                setLocal(false)
              }}
            >
              Clear filters
            </button>
          }
        >
          Try another search or browse all categories.
        </Empty>
      ) : (
        <section className="items-grid" aria-label="Available items">
          {results.map(({ item, owner }) => (
            <article className="item-card" key={item.id}>
              <button
                className="card-main"
                aria-label={'View ' + item.name}
                onClick={() => open({ kind: 'explore', id: item.id })}
              >
                <div className="item-image">
                  <Picture src={item.photo} alt="" />
                  <span className="condition">{item.condition}</span>
                  {requests.has(item.id) && <span className="request-flag">Request sent</span>}
                </div>
                <div className="card-info">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate">{item.name}</h2>
                    <ChevronRight className="ml-auto text-[var(--green)]" size={18} />
                  </div>
                  <div className="flex items-center gap-2 mt-2 mb-3 text-sm muted">
                    <Avatar person={owner} size={25} />
                    <span className="truncate">
                      {firstName(owner)}
                      {owner.location && ' · ' + owner.location}
                    </span>
                  </div>
                  <div className="flex gap-2 items-center text-sm">
                    <ArrowRightLeft className="text-[var(--green)]" size={16} />
                    <span className="truncate">
                      {item.wants.length ? 'Wants ' + item.wants.join(', ') : 'Wants specific listings'}
                    </span>
                  </div>
                </div>
              </button>
            </article>
          ))}
        </section>
      )}
    </>
  )
}

function ListingChoice({
  item,
  label,
  selected,
  subtitle,
  onClick,
}: {
  item: Listing
  label: string
  selected: boolean
  subtitle: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label + ' ' + item.name}
      className="listing-choice"
      aria-pressed={selected}
      onClick={onClick}
    >
      <Picture className="thumbnail" src={item.photo} alt="" />
      <span className="min-w-0">
        <strong className="block truncate">{item.name}</strong>
        <span className="block truncate text-sm muted">{subtitle}</span>
      </span>
      <span className="choice-tick">{selected && <Check size={15} strokeWidth={3} />}</span>
    </button>
  )
}

export function ExactPicker({ ids, setIds }: { ids: string[]; setIds: (ids: string[]) => void }) {
  const { data } = useApp()
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const results = expanded ? search(catalog(data), query) : []
  function toggle(id: string) {
    setIds(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id])
  }
  return (
    <div className="exact-picker">
      <button
        type="button"
        className="row-link"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <Compass size={19} />
        Choose exact items
        <ChevronDown size={17} className={'ml-auto ' + (expanded ? 'rotate-180' : '')} />
      </button>
      <p className="muted text-sm">
        Each new selection sends a request when you save, even if the owner hasn’t asked for your item.
      </p>
      {!!ids.length && (
        <div className="grid gap-2 mt-3">
          {ids.map((id) => {
            const item = data.listings.find((i) => i.id === id)
            const owner = data.profiles.find((p) => p.id === item?.ownerId)
            return (
              <button
                type="button"
                key={id}
                className="exact-selection"
                aria-label={'Remove exact item ' + (item?.name ?? 'unavailable')}
                onClick={() => toggle(id)}
              >
                {item && <Picture className="thumbnail" src={item.photo} alt="" />}
                <span className="truncate">
                  {item?.name ?? 'Unavailable item'}
                  {item?.status !== 'active' ? ' · Unavailable' : owner && ' · ' + owner.name}
                </span>
                <X size={16} className="ml-auto" />
              </button>
            )
          })}
        </div>
      )}
      {expanded && (
        <div className="mt-3">
          <SearchItems query={query} setQuery={setQuery} />
          <div className="listing-choices mt-2">
            {results.map(({ item, owner }) => (
              <ListingChoice
                key={item.id}
                item={item}
                label="Want"
                selected={ids.includes(item.id)}
                onClick={() => toggle(item.id)}
                subtitle={owner.name + ' · ' + item.condition}
              />
            ))}
            {!results.length && (
              <p className="text-sm muted py-3">
                {query ? 'No items found.' : 'No one else has an active listing yet.'}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function ExploreDetails({ id, offerId }: { id: string; offerId?: string }) {
  const { data, items, open, go, repo, toast } = useApp()
  const { busy, error, run } = useAction()
  const [choice, setChoice] = useState(offerId)
  const target = data.listings.find(
    (i) => i.id === id && i.ownerId !== data.uid && i.status === 'active',
  )
  const owner = data.profiles.find((p) => p.id === target?.ownerId)
  if (!target || !owner)
    return (
      <Modal title="Listing unavailable">
        <p className="modal-body">This item is no longer available for a swap.</p>
      </Modal>
    )
  const offers = items.filter((i) => i.status === 'active')
  const selected = offers.find((i) => i.id === choice)
  const pairFor = (item: Listing) =>
    data.matches.find(
      (m) => m.itemIds.length === 2 && m.itemIds.includes(id) && m.itemIds.includes(item.id),
    )
  const pair = selected && pairFor(selected)
  const pending = pair?.status === 'pending'
  const retry = pair?.status === 'declined'
  return (
    <Modal title="Listing details" busy={busy}>
      <div className="modal-body stack">
        <Picture className="detail-photo" src={target.photo} alt={target.name} />
        <div>
          <h2>{target.name}</h2>
          <p className="muted text-sm mt-1">
            {target.category} · {target.condition} · Listed {timeAgo(target.createdAt).toLowerCase()}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Avatar person={owner} size={40} />
          <div>
            <strong>{owner.name}</strong>
            <p className="muted text-sm">{owner.location}</p>
          </div>
        </div>
        {target.description && <p className="whitespace-pre-line">{target.description}</p>}
        <div>
          <div className="wants-label mb-2">
            <ArrowRightLeft size={16} />
            Wants
          </div>
          <div className="tags">
            {target.wants.length ? (
              target.wants.map((w) => <span key={w}>{w}</span>)
            ) : (
              <span>Specific listings</span>
            )}
          </div>
        </div>
        <div className="border-t border-[var(--line)] pt-4">
          <h3>What would you offer?</h3>
          <p className="muted text-sm mt-1 mb-3">
            You can suggest any active item. You both need to accept before it’s reserved.
          </p>
          <div className="listing-choices">
            {offers.map((item) => {
              const match = pairFor(item)
              const subtitle =
                match?.status === 'declined'
                  ? 'Declined · Request again'
                  : match?.status === 'pending'
                    ? 'View existing match'
                    : item.condition
              return (
                <ListingChoice
                  key={item.id}
                  item={item}
                  label="Offer"
                  selected={item.id === choice}
                  subtitle={subtitle}
                  onClick={() => setChoice(item.id)}
                />
              )
            })}
          </div>
          <button
            className="row-link text-[var(--green)]"
            disabled={busy}
            onClick={() => open({ kind: 'listing', wantedId: id })}
          >
            <Plus size={18} />
            List a new item to offer
          </button>
        </div>
        <ErrorNotice error={error} />
        {!!offers.length && (
          <button
            className="btn"
            disabled={busy || !selected}
            onClick={() => {
              if (!selected) return
              if (pending) return open({ kind: 'swap', id: pair.id })
              void run(async () => {
                await repo.request(selected.id, id)
                go('matches')
                toast('Swap request sent to ' + firstName(owner))
              })
            }}
          >
            {busy ? <Spinner /> : <ArrowRightLeft size={18} />}
            {pending ? 'View match' : retry ? 'Request again' : 'Send request'}
          </button>
        )}
      </div>
    </Modal>
  )
}
