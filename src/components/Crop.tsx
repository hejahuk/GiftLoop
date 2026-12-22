import { useEffect, useRef, useState } from 'react'
import { ErrorNotice, useAction } from './Common'
export function Crop({ src, apply }: { src: string; apply: (b: Blob) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [params, set] = useState([1, 50, 50])
  const [ready, readySet] = useState(false)
  const { run, busy, error } = useAction()
  useEffect(() => {
    let cancelled = false
    const img = new Image()
    img.src = src
    readySet(false)
    img
      .decode()
      .then(() => {
        if (cancelled) return
        const c = canvas.current!
        const size = Math.min(img.width, img.height) / params[0]
        c.width = c.height = Math.min(1200, Math.floor(size))
        c.getContext('2d')!.drawImage(
          img,
          ((img.width - size) * params[1]) / 100,
          ((img.height - size) * params[2]) / 100,
          size,
          size,
          0,
          0,
          c.width,
          c.height,
        )
        readySet(true)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [params, src])
  return (
    <details className="access">
      <summary>Crop cover</summary>
      <canvas ref={canvas} className="w-44 mx-auto rounded-xl" aria-label="Square crop preview" />
      {['Zoom', 'Horizontal position', 'Vertical position'].map((label, i) => (
        <label key={label} className="field">
          {label}
          <input
            type="range"
            min={i ? 0 : 1}
            max={i ? 100 : 3}
            step={i ? 1 : 0.05}
            value={params[i]}
            onChange={(e) => set(params.map((p, j) => (i === j ? +e.target.value : p)))}
          />
        </label>
      ))}
      <button
        className="btn small"
        disabled={busy || !ready}
        type="button"
        onClick={() =>
          run(async () =>
            apply(
              await new Promise<Blob>((resolve, reject) =>
                canvas.current!.toBlob(
                  (b) => (b ? resolve(b) : reject(Error('Could not crop photo.'))),
                  'image/jpeg',
                  0.9,
                ),
              ),
            ),
          )
        }
      >
        Apply crop
      </button>
      <ErrorNotice error={error} />
    </details>
  )
}
