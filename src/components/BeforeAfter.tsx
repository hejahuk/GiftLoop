import { useState } from 'react'
import { ChevronsLeftRight, GalleryHorizontal } from 'lucide-react'
import type { Pair } from '../state'
import { Picture, Select } from './Common'
import './compare.css'

export function BeforeAfter({ pair }: { pair: Pair }) {
  const [cut, move] = useState(50)
  const [left, chooseLeft] = useState(0)
  const [right, chooseRight] = useState(0)
  if (pair.match.status !== 'completed' || pair.theirs.sealed) return null
  const give = pair.bundle?.give ?? [pair.mine]
  const get = pair.bundle?.get ?? [pair.theirs]
  const before = give[left] ?? give[0],
    after = get[right] ?? get[0]
  return (
    <details className="compare-items">
      <summary>
        <GalleryHorizontal size={19} />
        Before &amp; after
      </summary>
      <div className="compare-frame">
        <Picture src={after.photo} alt={'Received ' + after.name} />
        <div className="compare-clip" style={{ clipPath: 'inset(0 ' + (100 - cut) + '% 0 0)' }}>
          <Picture src={before.photo} alt={'Gave ' + before.name} />
        </div>
        <div className="compare-line" style={{ left: cut + '%' }}>
          <ChevronsLeftRight size={34} />
        </div>
        <input
          type="range"
          value={cut}
          onChange={(e) => move(Number(e.target.value))}
          min={0}
          max={100}
          aria-label="Compare swap photos"
          aria-valuetext={cut + '% before, ' + (100 - cut) + '% after'}
        />
      </div>
      <div className="grid grid-cols-2 gap-3 mt-3">
        {[give, get].map((choices, i) => (
          <div className="field min-w-0" key={i}>
            <strong>{i ? 'After' : 'Before'}</strong>
            {choices.length > 1 ? (
              <Select
                aria-label={i ? 'After item' : 'Before item'}
                value={i ? right : left}
                onChange={(e) => (i ? chooseRight : chooseLeft)(Number(e.target.value))}
              >
                {choices.map((item, n) => (
                  <option key={item.id} value={n}>
                    {item.name}
                  </option>
                ))}
              </Select>
            ) : (
              <span className="text-sm muted">{choices[0].name}</span>
            )}
          </div>
        ))}
      </div>
    </details>
  )
}
