import { useState } from 'react'
import { Check, PackageOpen, Plus, X } from 'lucide-react'
import type { Listing } from '../data/types'
import { firstName, useApp, type Pair } from '../state'
import { ErrorNotice, Modal, Picture, Spinner, useAction } from './Common'
import { DragItem } from './DragItem'
import { EnlargePhoto } from './ItemSpin'
import './bundle.css'

export function BundleView({ pair, full }: { pair: Pair; full: boolean }) {
  const { open } = useApp()
  const { match, bundle, theirs } = pair
  if (!bundle) return null
  return (
    <div>
      <div className="exchange">
        {[bundle.give, bundle.get].map((group, k) => (
          <div key={k}>
            <span className="exchange-label">
              {k ? 'You get' : 'You give'} · {group.length}
            </span>
            {group.map((item) => (
              <div className="bundle-line" key={item.id}>
                {full ? (
                  <EnlargePhoto item={item}>
                    <Picture className="thumbnail" src={item.photo} alt={item.name} />
                  </EnlargePhoto>
                ) : (
                  <Picture className="thumbnail" src={item.photo} alt="" />
                )}
                <div>
                  <strong>{item.name}</strong>
                  {full && <span className="block text-xs muted">{item.condition}</span>}
                </div>
                {full && item.description && <p className="text-xs">{item.description}</p>}
              </div>
            ))}
            {full && match.status === 'pending' && (
              <strong className="text-sm text-[var(--green)]">
                {match.accepted.includes(group[0].ownerId) ? 'Accepted' : 'Reviewing'}
              </strong>
            )}
          </div>
        ))}
      </div>
      {full && match.status === 'pending' && (
        <button
          className="change-offer"
          onClick={() => open({ kind: 'bundle', target: theirs.id, previous: match.id })}
        >
          <PackageOpen size={18} />
          Change bundle
        </button>
      )}
    </div>
  )
}

export function Basket({
  group,
  zone,
  title,
  remove,
}: {
  group: Listing[]
  zone: string
  title: string
  remove?: (item: Listing) => void
}) {
  return (
    <section data-drop={zone} className="bundle-box">
      <h3>
        <PackageOpen size={20} />
        {title} <small>{group.length}/4</small>
      </h3>
      <div>
        {group.map((i) =>
          remove ? (
            <button type="button" key={i.id} aria-label={'Remove ' + i.name} onClick={() => remove(i)}>
              <Picture src={i.photo} alt="" />
              <X size={16} />
            </button>
          ) : (
            <Picture key={i.id} src={i.photo} alt={i.name} />
          ),
        )}
      </div>
      <p>{group.map((i) => i.name).join(' · ') || 'Drop items here'}</p>
    </section>
  )
}
export function Rack({
  list,
  group,
  zone,
  toggle,
  disabled,
}: {
  list: Listing[]
  group: Listing[]
  zone: string
  toggle: (i: Listing) => void
  disabled: boolean
}) {
  return (
    <div className="bundle-rack">
      {list.map((i) => {
        const has = group.some((g) => g.id === i.id)
        return (
          <DragItem
            item={i}
            key={i.id}
            zone={zone}
            place={() => {
              if (!has) toggle(i)
            }}
            onClick={() => toggle(i)}
            disabled={disabled || (!has && group.length >= 4)}
            aria-pressed={has}
            aria-label={'Pack ' + i.name}
          >
            <Picture src={i.photo} alt="" />
            <span>{i.name}</span>
            <b>{has ? <Check size={15} /> : <Plus size={15} />}</b>
          </DragItem>
        )
      })}
    </div>
  )
}

export function BundleEditor({ target, previous }: { target: string; previous?: string }) {
  const { pairs, data, me, repo, open, toast, go } = useApp()
  const { busy, error, run } = useAction()
  const list = data.listings.filter((i) => i.status === 'active' && !i.mystery)
  const current = pairs.find((p) => p.match.id === previous && p.match.status === 'pending' && !p.loop)
  const [table, setTable] = useState(!!current?.bundle)
  const [side, setSide] = useState<'give' | 'get'>('give')
  const [prior] = useState(current?.match)
  const other = list.find((i) => i.id === target && i.ownerId !== me.id)
  const person = data.profiles.find((p) => p.id === other?.ownerId)
  const [selected, set] = useState<Listing[]>(() =>
    current?.bundle
      ? [...current.bundle.give, ...current.bundle.get]
      : current
        ? [current.mine, current.theirs]
        : other
          ? [other]
          : [],
  )
  const invalid = selected.some((i) => !list.find((j) => j.id === i.id && i.revision === j.revision))
  if (
    !person ||
    !other ||
    invalid ||
    (previous && (!current || prior?.revision !== current.match.revision))
  )
    return (
      <Modal title="Offer changed">
        <p className="modal-body">These items changed. Review them again before sending a bundle.</p>
      </Modal>
    )
  const give = selected.filter((i) => i.ownerId === me.id)
  const get = selected.filter((i) => i.ownerId === person.id)
  const mine = list.filter((i) => i.ownerId === me.id)
  const duplicate = pairs.find(
    (p) =>
      p.match.status === 'pending' &&
      p.match.itemIds.length === selected.length &&
      selected.every((i) => p.match.itemIds.includes(i.id)),
  )
  const close = () =>
    previous ? open({ kind: 'swap', id: previous }) : open({ kind: 'explore', id: target })
  function toggle(item: Listing) {
    if (!busy)
      set((old) =>
        old.some((i) => i.id === item.id) ? old.filter((i) => i.id !== item.id) : [...old, item],
      )
  }
  return (
    <Modal title="Build a bundle" wide onClose={close} busy={busy}>
      <div className="modal-body stack">
        <div className="discovery-tabs trade-modes">
          <button aria-pressed={!table} onClick={() => setTable(false)}>
            My box
          </button>
          <button aria-pressed={table} onClick={() => setTable(true)}>
            Swap table
          </button>
        </div>
        {table ? (
          <>
            <p className="text-sm">
              Drag each item to its owner’s side or tap to add it. Tap a placed item to take it off the
              table.
            </p>
            <div className="swap-table">
              <Basket group={give} zone="give" title="You" remove={toggle} />
              <Basket group={get} zone="get" title={firstName(person)} remove={toggle} />
            </div>
            <div className="table-pick">
              <button aria-pressed={side === 'give'} onClick={() => setSide('give')}>
                Your items
              </button>
              <button aria-pressed={side === 'get'} onClick={() => setSide('get')}>
                {firstName(person)}’s items
              </button>
            </div>
            <Rack
              list={list.filter((i) => i.ownerId === (side === 'give' ? me.id : person.id))}
              group={side === 'give' ? give : get}
              zone={side}
              disabled={busy}
              toggle={toggle}
            />
          </>
        ) : (
          <>
            <p className="text-sm">
              Drag or tap items to pack your box. Switch to the table to change both sides.
            </p>
            <Basket group={give} zone="give" title="Your box" remove={toggle} />
            <Rack list={mine} group={give} zone="give" disabled={busy} toggle={toggle} />
            <Basket group={get} zone="get" title={'From ' + firstName(person)} />
          </>
        )}
        {mine.length < 2 && (
          <button className="row-link" onClick={() => open({ kind: 'listing' })}>
            <Plus size={18} />
            List another item
          </button>
        )}
        <p className="text-sm muted">
          {previous
            ? 'Sending a replacement closes the original chat and resets both approvals.'
            : table
              ? 'Propose one to four items per person. Both of you will need to approve the swap.'
              : 'Include at least three items in total. Both of you will need to approve the bundle.'}
        </p>
        <ErrorNotice error={error} />
        <button
          className="btn"
          disabled={
            busy ||
            !give.length ||
            !get.length ||
            (!table && selected.length < 3) ||
            (duplicate?.match.id === previous && !!previous)
          }
          onClick={() => {
            if (duplicate) return open({ kind: 'swap', id: duplicate.match.id })
            void run(async () => {
              const id = await repo.bundle(selected, prior)
              go('matches')
              open({ kind: 'swap', id })
              toast('Offer sent to ' + firstName(person))
            })
          }}
        >
          {busy ? <Spinner /> : <PackageOpen size={19} />}
          {duplicate && duplicate.match.id !== previous
            ? 'View existing trade'
            : table
              ? 'Propose trade'
              : previous
                ? 'Send revised bundle'
                : 'Send bundle'}
        </button>
      </div>
    </Modal>
  )
}
