import { useEffect, useRef, useState } from 'react'
import './gift-mascot.css'

let greeted = false

/** The poster is rendered from the same model, so the first 3D frame replaces it seamlessly. */
export function GiftMascot({ welcome = false }: { welcome?: boolean }) {
  const [enabled, setEnabled] = useState(false)
  const host = useRef<HTMLButtonElement>(null)
  const animate = useRef<() => void>(undefined)

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    function check() {
      setEnabled(!motion.matches && !connection?.saveData && !!window.WebGL2RenderingContext)
    }
    check()
    motion.addEventListener('change', check)
    return () => motion.removeEventListener('change', check)
  }, [])

  useEffect(() => {
    const button = host.current
    if (!button || !enabled) return
    let active = true
    let loading = false
    let gift: ReturnType<typeof import('./giftScene').makeGift>
    const canvas = document.createElement('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    const fallback = () => setEnabled(false)
    canvas.addEventListener('webglcontextlost', fallback)
    async function play() {
      if (!active || loading) return
      if (gift) return gift.play()
      loading = true
      try {
        const { makeGift } = await import('./giftScene')
        if (!active) return
        button!.append(canvas)
        gift = makeGift(canvas)
        if (!gift) return fallback()
        button!.dataset.ready = 'true'
        if (welcome) greeted = true
        gift.play()
      } catch {
        if (active) fallback()
      } finally {
        loading = false
      }
    }
    animate.current = play
    // Greet visitors once. On the match banner, only load Three.js on an explicit gesture.
    const timer = welcome && !greeted ? window.setTimeout(play, 400) : undefined
    return () => {
      active = false
      clearTimeout(timer)
      animate.current = undefined
      canvas.removeEventListener('webglcontextlost', fallback)
      gift?.dispose()
      canvas.remove()
      delete button.dataset.ready
    }
  }, [enabled, welcome])

  return (
    <span className={'gift-mascot ' + (welcome ? 'welcome-gift' : 'match-gift')}>
      <img src="/gift-mascot.webp" alt="" width={500} height={500} />
      {enabled && (
        <button
          type="button"
          aria-label="Play gift animation"
          ref={host}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') animate.current?.()
          }}
          onClick={() => animate.current?.()}
        />
      )}
    </span>
  )
}
