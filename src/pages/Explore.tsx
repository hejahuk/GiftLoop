import { ImageSearch } from '../components/Scanner'
import { Specs } from '../components/ListingOptions'
import { Safety } from '../components/Privacy'
import { createPortal } from 'react-dom'
import { ItemSpin } from '../components/ItemSpin'
import { DragItem } from '../components/DragItem'
import { ListingChoice } from '../components/ListingChoice'
import { lazy, Suspense, useState } from 'react'
import {
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  Compass,
  MapPin,
  PackagePlus,
  Map as MapIcon,
  Heart,
  LayoutGrid,
  GalleryHorizontalEnd,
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

import { SwipeDeck } from '../components/SwipeDeck'
import './discovery.css'

const ExploreMap = lazy(() => import('../components/ExploreMap'))

function catalog(data: Snapshot) {
  const owners = new Map(data.profiles.map((p) => [p.id, p]))
  return data.listings
    .filter(
      (item) =>
        item.ownerId !== data.uid &&
        item.status === 'active' &&
        owners.has(item.ownerId) &&
        !(data.demoUsername && item.demoCopyOf),
    )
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
  const { data, me, pairs, open, repo, toast, go } = useApp()
  const [mode, setMode] = useState<'Browse' | 'Swipe' | 'Saved' | 'Map'>('Browse')
  const { run, busy, error } = useAction()
  const [dragging, drag] = useState(false)
  const saved = new Set(me.saved)
  function save(id: string, value: boolean, done?: () => void) {
    void run(async () => {
      await repo.saveInterest(id, value)
      toast(value ? 'Saved to your wishlist' : 'Removed from your wishlist')
      done?.()
    })
  }
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [local, setLocal] = useState(false)
  const [order, sort] = useState<string[]>([])
  const ranks = new Map(order.map((id, i) => [id, i]))
  const all = catalog(data)
  if (order.length)
    all.sort((a, b) => (ranks.get(a.item.id) ?? Infinity) - (ranks.get(b.item.id) ?? Infinity))
  const count = all.filter(({ item }) => saved.has(item.id)).length
  const categories = new Set(all.map(({ item }) => item.category))
  if (category) categories.add(category)
  const results = search(all, query).filter(
    ({ item, owner }) =>
      (mode !== 'Saved' || saved.has(item.id)) &&
      (!category || item.category === category) &&
      (!local || sameCity(me.location, owner.location)),
  )
  const requests = new Set(
    pairs.filter((p) => !p.loop && p.match.requestedBy === me.id).map((p) => p.theirs.id),
  )
  return (
    <>
      <div className="heading">
        <h1>Explore</h1>
        {repo.plaza && !data.demoUsername && (
          <button className="btn small village-link" onClick={() => go('live')}>
            3D village
          </button>
        )}
        <button
          className={'btn small ' + (local ? '' : 'outline')}
          aria-pressed={local}
          onClick={() => setLocal(!local)}
        >
          <MapPin size={16} /> Same city
        </button>
      </div>
      <div className="discovery-tabs" role="group" aria-label="Explore views">
        {(
          [
            ['Browse', LayoutGrid],
            ['Swipe', GalleryHorizontalEnd],
            ['Saved', Heart],
            ['Map', MapIcon],
          ] as const
        ).map(([name, Icon]) => (
          <button key={name} aria-pressed={mode === name} onClick={() => setMode(name)}>
            <Icon size={16} />
            {name}
            {name === 'Saved' && count > 0 && <small>{count}</small>}
          </button>
        ))}
      </div>
      <ErrorNotice error={error} />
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
      <ImageSearch sort={sort} />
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
        <Empty
          icon={Compass}
          title="No other listings yet"
          action={
            data.demoUsername && (
              <button className="btn" onClick={() => open({ kind: 'user' })}>
                Switch Demo User
              </button>
            )
          }
        >
          {data.demoUsername
            ? 'There are no available items from other profiles. Switch demo user and add a listing to make it appear here.'
            : 'Only active items from other people appear here. Items reserved for swaps leave Explore.'}
        </Empty>
      ) : mode === 'Saved' && !count ? (
        <Empty
          icon={Heart}
          title="Your wishlist is empty"
          action={
            <button className="btn" onClick={() => setMode('Browse')}>
              Browse items
            </button>
          }
        >
          Save items to revisit them here. Only you can see this list.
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
      ) : mode === 'Map' ? (
        <Suspense fallback={<Spinner />}>
          <ExploreMap entries={results} />
        </Suspense>
      ) : mode === 'Swipe' ? (
        <SwipeDeck key={[query, category, local].join('/')} entries={results} save={save} busy={busy} />
      ) : (
        <>
          <section className="items-grid" aria-label="Available items">
            {results.map(({ item, owner }) => (
              <article className="item-card" key={item.id}>
                <button
                  className="card-main"
                  aria-label={'View ' + item.name}
                  onClick={() => open({ kind: 'explore', id: item.id })}
                >
                  <div className={item.mystery ? 'item-image mystery-photo' : 'item-image'}>
                    <Picture src={item.photo} alt="" />
                  </div>
                  <div className="card-info">
                    <div className="item-meta">
                      <span className="condition">{item.mystery ?? item.condition}</span>
                      {requests.has(item.id) && <span className="request-flag">Request sent</span>}
                    </div>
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
                        {item.wants.length
                          ? 'Wants ' + item.wants.join(', ')
                          : 'Wants specific listings'}
                      </span>
                    </div>
                  </div>
                </button>
                <DragItem
                  item={item}
                  zone="wishlist"
                  place={() => save(item.id, true)}
                  onDragChange={drag}
                  title="Tap to save or drag to the heart"
                  className="save-chip"
                  disabled={busy}
                  aria-label={(saved.has(item.id) ? 'Unsave ' : 'Save ') + item.name}
                  aria-pressed={saved.has(item.id)}
                  onClick={() => save(item.id, !saved.has(item.id))}
                >
                  <Heart size={19} fill={saved.has(item.id) ? 'currentColor' : 'none'} />
                </DragItem>
              </article>
            ))}
          </section>
          {(dragging || (mode === 'Browse' && count > 0)) &&
            createPortal(
              <button
                className={'wish-tray' + (dragging ? ' catching' : '')}
                aria-label="Open wishlist"
                data-drop="wishlist"
                onClick={() => {
                  setMode('Saved')
                  setLocal(false)
                  setQuery('')
                  setCategory('')
                  window.scrollTo(0, 0)
                }}
              >
                {dragging && <span>Drop to save</span>}
                <Heart size={58} fill="currentColor" strokeWidth={1} />
                <b>{dragging ? '+' : count}</b>
              </button>,
              document.body,
            )}
        </>
      )}
    </>
  )
}

export function ExactPicker({ ids, setIds }: { ids: string[]; setIds: (ids: string[]) => void }) {
  const { data } = useApp()
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const results = expanded ? search(catalog(data), query).filter(({ item }) => !item.mystery) : []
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
  const offers = items.filter((i) => i.status === 'active' && !i.mystery)
  if (target.mystery) {
    const match = data.matches.find((m) => m.itemIds.includes(id) && m.status === 'pending')
    return (
      <Modal title="Mystery Box">
        <div className="modal-body stack">
          <div className="box-info text-center">
            <img src="/gift-mascot.webp" alt="" className="w-32 mx-auto" />
            <h2>
              {target.category} · {target.mystery}
            </h2>
            <p>
              {target.condition} · From {firstName(owner)}
            </p>
          </div>
          <p>
            Offer a box in the same value range. {firstName(owner)} is looking for{' '}
            {target.wants.join(', ')}. You’ll see the contents after completing the exchange.
          </p>
          <button
            className="btn"
            onClick={() =>
              match
                ? open({ kind: 'swap', id: match.id })
                : open({ kind: 'listing', boxTarget: target })
            }
          >
            {match ? 'View match' : 'Prepare a mystery box'}
          </button>
        </div>
      </Modal>
    )
  }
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
        <ItemSpin item={target} />
        <Specs item={target} />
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
        <Safety target={owner.id} />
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
          <button
            className="change-offer mb-3"
            onClick={() => open({ kind: 'bundle', target: target.id })}
          >
            <PackagePlus size={17} />
            Build a bundle
          </button>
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
