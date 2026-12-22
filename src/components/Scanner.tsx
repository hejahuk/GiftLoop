import { useState } from 'react'
import { ScanLine } from 'lucide-react'
import { useApp } from '../state'
import { ErrorNotice, Spinner, useAction } from './Common'
import { inspect, similar } from '../data/vision'
export function Scanner({ file, add }: { file: Blob; add: (values: string[]) => void }) {
  const { data, items } = useApp()
  const [result, set] = useState<Awaited<ReturnType<typeof inspect>>>()
  const [duplicate, warn] = useState('')
  const { run, error, busy } = useAction()
  return (
    <div className="stack">
      <button
        type="button"
        className="btn small outline"
        disabled={busy}
        onClick={() =>
          run(async () => {
            try {
              const match = (
                await similar(
                  file,
                  items.filter((i) => i.status === 'active'),
                )
              )[0]
              if (match && match.diff < 5)
                warn(
                  'Similar photo to ' +
                    items.find((i) => i.id === match.id)?.name +
                    '. Check before posting.',
                )
              set(
                await inspect(
                  file,
                  data.listings.filter((i) => i.ownerId !== data.uid),
                ),
              )
            } catch {
              throw Error('Photo suggestions unavailable. Enter your details manually.')
            }
          })
        }
      >
        {busy ? <Spinner /> : <ScanLine size={17} />}{' '}
        {busy ? 'Checking on this device…' : 'Suggest from photo'}
      </button>
      {duplicate && <p role="status">{duplicate}</p>}
      {result && (
        <div className="notice stack" role="status">
          <strong>AI suggestions · review before using</strong>
          <p>
            {result.labels.join(', ') || 'No object identified'} · {result.shade}. {result.notes}
          </p>
          <button
            type="button"
            className="btn small"
            onClick={(e) => {
              const form = e.currentTarget.form!
              const fill = (key: string, text: string) => {
                const input = form.elements.namedItem(key) as HTMLInputElement | null
                if (input && !input.value) input.value = text
              }
              const { category, shade } = result
              if (category) {
                fill('category', category)
                fill('name', shade + ' ' + category.toLowerCase())
                fill('description', shade + ' ' + category.toLowerCase() + ' available for exchange.')
              }
              fill('colour', shade)
            }}
          >
            Fill empty fields
          </button>
          {result.suggestions.length > 0 && (
            <button type="button" onClick={() => add(result.suggestions)}>
              Add wants from compatible listings · {result.suggestions.join(', ')}
            </button>
          )}
        </div>
      )}
      <ErrorNotice error={error} />
    </div>
  )
}
export function ImageSearch({ sort }: { sort: (ids: string[]) => void }) {
  const { data } = useApp()
  const { run, busy, error } = useAction()
  const [active, toggle] = useState(false)
  return (
    <div className="flex gap-3 flex-wrap items-center mb-3">
      <label className="btn outline small relative">
        <ScanLine size={16} /> {busy ? 'Comparing…' : 'Search by photo'}
        <input
          className="absolute inset-0 opacity-0 w-full"
          disabled={busy}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file)
              void run(async () => {
                if (file.size > 32000000) throw Error('Choose a smaller image.')
                const results = await similar(
                  file,
                  data.listings.filter(
                    (i) => i.ownerId !== data.uid && i.status === 'active' && !i.mystery,
                  ),
                )
                sort(results.map((i) => i.id))
                toggle(true)
              })
          }}
        />
      </label>
      {active && (
        <button
          className="text-sm underline"
          onClick={() => {
            toggle(false)
            sort([])
          }}
        >
          Clear colour similarity sort (first 96)
        </button>
      )}
      <ErrorNotice error={error} />
    </div>
  )
}
