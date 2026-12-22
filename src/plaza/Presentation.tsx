import { useEffect, useState, useRef } from 'react'
import { Maximize, Minimize, ChevronLeft, ChevronRight, Play, Pause, RotateCcw } from 'lucide-react'
import { World } from './World'
import { sample, themes, type Theme } from './model'
import { useApp } from '../state'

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

const story = [
  ['Meet the group', 'Mia has headphones and wants a camera. Sam has a camera but wants a skateboard.'],
  [
    'Why two won’t do',
    'Nobody wants what their preferred partner offers in return. We need another person to close the loop.',
  ],
  [
    'Connect three people',
    'Alice can give Sam her skateboard and take Mia’s headphones. Min is waiting with another camera.',
  ],
  ['Follow the gifts', 'Watch the arrowheads. Every parcel moves to the person who picked it.'],
  ['Sam leaves', 'The original loop breaks. Mia also chose Min’s film camera as a second option.'],
  [
    'A new way around',
    'Min wants Alice’s skateboard. Three people still get a gift, even with Sam gone.',
  ],
  ['The exchange', 'Mia gets the film camera, Min gets the skateboard and Alice gets the headphones.'],
  [
    'Pass it on',
    'That was a simulation. Open a live room to invite real players with a QR code. Each person chooses and confirms their own swap.',
  ],
]
export function Presentation() {
  const { go } = useApp()
  const [theme, setTheme] = useState<Theme>('plaza')
  const [step, setStep] = useState(0)
  const [auto, setAuto] = useState(false)
  const [pair, setPair] = useState(false)
  const [time, setTime] = useState(Date.now)
  const jump = (s: number) => {
    setStep(s)
    setTime(Date.now())
  }
  useEffect(() => {
    if (!auto) return
    const timer = setTimeout(() => {
      if (step === story.length - 1) setAuto(false)
      else jump(step + 1)
    }, 15000)
    return () => clearTimeout(timer)
  }, [auto, step])
  const network = sample(
    pair ? 'pair' : step >= 4 ? 'rematch' : 'ring',
    pair || (step >= 2 && step !== 4),
  )
  return (
    <Projector>
      <button className="back-link" onClick={() => go('live')}>
        <ChevronLeft size={17} />
        Live rooms
      </button>
      <div className="live-layout tour">
        <World
          network={network}
          theme={theme}
          start={!pair && (step === 3 || step === 6) ? time + 600 : undefined}
        />
        <section className="live-panel">
          <div className="eyebrow">Simulated participants</div>
          <h1>{pair ? 'A direct swap' : story[step][0]}</h1>
          <p>
            {pair
              ? 'Sam wants headphones and Mia wants a camera. They can exchange directly. Select either person to see their gift.'
              : story[step][1]}
          </p>
          <div className="live-fields">
            <label>
              Scenario
              <select
                value={pair ? 'pair' : 'loop'}
                onChange={(e) => {
                  setPair(e.target.value === 'pair')
                  jump(0)
                  setAuto(false)
                }}
              >
                <option value="loop">Circular swap</option>
                <option value="pair">Two friends</option>
              </select>
            </label>
            <label>
              Setting
              <select value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
                {Object.entries(themes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!pair && (
            <>
              <div className="story-steps">
                {story.map(([title], i) => (
                  <button
                    key={i}
                    aria-label={title}
                    aria-current={step === i ? 'step' : undefined}
                    onClick={() => jump(i)}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between">
                <button
                  aria-label="Previous scene"
                  className="icon-btn"
                  disabled={step === 0}
                  onClick={() => jump(step - 1)}
                >
                  <ChevronLeft />
                </button>
                <b>Scene {step + 1} of 8</b>
                <button className="btn small" onClick={() => jump((step + 1) % 8)}>
                  {step === 7 ? 'Restart' : 'Next scene'}
                  <ChevronRight size={16} />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  className="btn small outline"
                  onClick={() => {
                    if (!auto && step === 7) jump(0)
                    setAuto(!auto)
                  }}
                >
                  {auto ? <Pause size={16} /> : <Play size={16} />}
                  {auto ? 'Pause' : 'Autoplay · 2 min'}
                </button>
                <button
                  className="btn small outline"
                  onClick={() => {
                    setAuto(false)
                    jump(0)
                  }}
                >
                  <RotateCcw size={16} />
                  Reset
                </button>
              </div>
            </>
          )}
          <button className="back-link" onClick={() => go('live')}>
            Open live rooms
          </button>
        </section>
      </div>
    </Projector>
  )
}
