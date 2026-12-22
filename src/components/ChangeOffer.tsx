import { useState } from 'react'
import { ArrowRightLeft, Plus } from 'lucide-react'
import { firstName, useApp } from '../state'
import { ErrorNotice, Modal, Picture, Spinner, useAction } from './Common'
import { ListingChoice } from './ListingChoice'

export function ChangeOffer({ id }: { id: string }) {
  const { open, repo, items, pairs, toast } = useApp()
  const { busy, error, run, setError } = useAction()
  const [choice, choose] = useState<{ id: string; revision: number }>()
  const pair = pairs.find((p) => p.match.id === id && !p.loop && p.match.status === 'pending')
  const [reviewed] = useState(pair?.match.revision ?? 1)
  if (!pair || reviewed !== (pair.match.revision ?? 1)) {
    return (
      <Modal title="Offer unavailable">
        <p className="modal-body">
          This match is no longer open for changes. Check Matches for updates.
        </p>
      </Modal>
    )
  }
  const { partner, mine, theirs } = pair
  const returnToSwap = () => open({ kind: 'swap', id })
  const existing = new Map(
    pairs
      .filter((p) => !p.loop && !p.bundle && p.theirs.id === theirs.id)
      .map((p) => [p.mine.id, p.match.id]),
  )
  const offers = items
    .filter((i) => i.id !== mine.id && i.status === 'active' && !i.mystery)
    .sort(
      (a, b) =>
        Number(theirs.wants.includes(b.category)) - Number(theirs.wants.includes(a.category)) ||
        b.createdAt - a.createdAt,
    )
  const selected = offers.find((i) => i.id === choice?.id && (i.revision ?? 1) === choice.revision)
  const current = selected && existing.get(selected.id)
  return (
    <Modal title="Change your offer" onClose={returnToSwap} busy={busy}>
      <div className="modal-body stack">
        <div className="offer-preview">
          <div>
            <Picture src={(selected ?? mine).photo} alt="" className="thumbnail" />
            <div>
              <span>{selected ? 'New offer' : 'Current offer'}</span>
              <strong>{(selected ?? mine).name}</strong>
            </div>
          </div>
          <ArrowRightLeft size={18} />
          <div>
            <Picture src={theirs.photo} alt="" className="thumbnail" />
            <div>
              <span>From {firstName(partner)}</span>
              <strong>{theirs.name}</strong>
            </div>
          </div>
        </div>
        <div>
          <h3>Offer a different item</h3>
          {offers.length ? (
            <div className="listing-choices mt-3">
              {offers.map((item) => (
                <ListingChoice
                  key={item.id}
                  item={item}
                  label="Offer"
                  selected={selected?.id === item.id}
                  subtitle={
                    existing.has(item.id)
                      ? 'Already matched'
                      : theirs.wants.includes(item.category)
                        ? 'Wanted by ' + firstName(partner)
                        : item.condition
                  }
                  onClick={() => {
                    if (!busy) {
                      choose({ id: item.id, revision: item.revision ?? 1 })
                      setError('')
                    }
                  }}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm muted mt-1">
              List another item to offer in place of your {mine.name}.
            </p>
          )}
          <button
            className="row-link text-[var(--green)]"
            disabled={busy}
            onClick={() => open({ kind: 'listing', returnToOffer: id })}
          >
            <Plus size={18} /> List another item
          </button>
        </div>
        {offers.length > 0 && (
          <p className="text-sm muted">
            {current
              ? 'These items already have a match. Opening it will leave your current offer in place.'
              : 'Sending a new offer closes this chat. Both of you will need to approve the new trade.'}
          </p>
        )}
        <ErrorNotice
          error={
            error || (choice && !selected ? 'Your alternative changed. Choose an item again.' : '')
          }
        />
        <div className="actions">
          <button className="btn outline" disabled={busy} onClick={returnToSwap}>
            Back
          </button>
          {offers.length > 0 && (
            <button
              className="btn"
              disabled={busy || !selected}
              onClick={() => {
                if (!selected) return
                if (current) return open({ kind: 'swap', id: current })
                void run(async () => {
                  const next = await repo.counter(id, selected.id, reviewed, selected.revision ?? 1)
                  open({ kind: 'swap', id: next })
                  toast('New offer sent to ' + firstName(partner))
                })
              }}
            >
              {busy && <Spinner />}
              {current ? 'View match' : 'Send new offer'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
