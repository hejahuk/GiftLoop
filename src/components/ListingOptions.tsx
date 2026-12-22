import { useApp } from '../state'
import { categories, conditions } from '../data/categories'
import type { Listing } from '../data/types'
import { useAction, ErrorNotice } from './Common'

export function ListingOptions({ item }: { item?: Listing }) {
  const t = item?.terms
  return (
    <details className="access">
      <summary>Details &amp; exchange limits</summary>
      <div className="stack mt-3">
        <div className="form-grid">
          {(
            [
              ['brand', 'Brand'],
              ['colour', 'Colour'],
              ['size', 'Size'],
              ['area', 'Exchange area'],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="field">
              {label}
              <input
                name={k}
                maxLength={80}
                placeholder={k === 'area' ? 'Area, City' : undefined}
                defaultValue={t?.[k]}
              />
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="local" defaultChecked={t?.local} />
          Only match in this city
        </label>
        <div className="form-grid">
          <label className="field">
            Availability
            <select name="when" defaultValue={t?.when}>
              <option value="">Flexible</option>
              <option>Weekdays</option>
              <option>Weekends</option>
            </select>
          </label>
          <label className="field">
            Expires
            <input
              type="datetime-local"
              name="expires"
              defaultValue={
                t?.expires
                  ? new Date(t.expires - new Date(t.expires).getTimezoneOffset() * 60000)
                      .toISOString()
                      .slice(0, 16)
                  : ''
              }
            />
          </label>
          <label className="field">
            Estimated value (S$)
            <input
              type="number"
              min="0"
              max="1000000"
              step=".01"
              name="value"
              defaultValue={t?.value}
            />
          </label>
          <label className="field">
            Minimum quality
            <select name="quality" defaultValue={t?.quality}>
              <option value="">Any</option>
              {conditions.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Accept from (S$)
            <input name="minimum" type="number" min="0" step=".01" defaultValue={t?.minimum} />
          </label>
          <label className="field">
            Accept up to (S$)
            <input name="maximum" type="number" min="0" step=".01" defaultValue={t?.maximum} />
          </label>
        </div>
        <p className="text-sm muted">
          A value limit excludes items without an estimate. These details are public. Use a general area
          only.
        </p>
        <label className="field">
          Exclude categories
          <select name="avoid" multiple defaultValue={t?.avoid ?? []} style={{ height: 105 }}>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
    </details>
  )
}
export function Specs({ item }: { item: Listing }) {
  const t = item.terms
  if (!t || item.mystery) return null
  return (
    <p className="text-sm muted">
      {[
        t.brand,
        t.colour,
        t.size,
        t.value != null ? 'S$' + t.value : undefined,
        t.area,
        t.when,
        t.expires ? 'Until ' + new Date(t.expires).toLocaleDateString() : null,
      ]
        .filter(Boolean)
        .join(' · ')}
    </p>
  )
}
export function Availability({ item }: { item: Listing }) {
  const { repo, open, toast } = useApp()
  const { run, error, busy } = useAction()
  if (!repo.pause || item.mystery) return null
  const paused = item.status === 'paused'
  return (
    <>
      <button
        className="btn outline small"
        disabled={busy}
        onClick={() =>
          run(async () => {
            await repo.pause!(item.id, !paused)
            toast(paused ? 'Listing active' : 'Listing paused')
            open(null)
          })
        }
      >
        {paused ? 'Resume listing' : 'Pause listing'}
      </button>
      <ErrorNotice error={error} />
    </>
  )
}
