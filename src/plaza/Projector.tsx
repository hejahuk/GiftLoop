import { useEffect, useRef, useState } from 'react'
import { Maximize, Minimize } from 'lucide-react'

export function Projector({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [big, setBig] = useState(false)
  useEffect(() => {
    const change = () => setBig(!!document.fullscreenElement)
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setBig(false)
    }
    document.addEventListener('fullscreenchange', change)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('fullscreenchange', change)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  return (
    <div ref={ref} className={big ? 'projector big' : 'projector'}>
      <button
        className="btn small outline project-toggle"
        aria-pressed={big}
        onClick={() => {
          if (big) {
            if (document.fullscreenElement) void document.exitFullscreen()
            setBig(false)
          } else {
            setBig(true)
            void ref.current?.requestFullscreen?.().catch(() => {})
          }
        }}
      >
        {big ? <Minimize size={16} /> : <Maximize size={16} />}
        {big ? 'Exit' : 'Projector'}
      </button>
      {children}
    </div>
  )
}
