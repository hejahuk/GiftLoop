import { useEffect, useRef, useState } from 'react'
import { Vibrate, Volume2, VolumeX } from 'lucide-react'
import { transferStyle } from './screenMap'
import type { Room } from './room'

export function Transfer({ room, offset }: { room: Room; offset: number }) {
  const audio = useRef<AudioContext | undefined>(undefined)
  const [sound, setSound] = useState(false)
  const [buzz, setBuzz] = useState(false)
  const [tick, setTick] = useState(() => Date.now() + offset)
  const start = room.start
  const self = room.people.find((p) => p.id === room.me)!
  const incoming = room.people.find((p) => p.id === room.from[room.me])
  const result = room.history[0]?.results.find((r) => r.name === self.name)
  const [notice, setNotice] = useState('')
  useEffect(
    () => () => {
      void audio.current?.close()
    },
    [],
  )
  useEffect(() => {
    if (!start) return
    const update = () => setTick(Date.now() + offset)
    update()
    if (start + 3100 < Date.now() + offset) return
    const interval = setInterval(update, 80)
    const finish = setTimeout(
      () => {
        clearInterval(interval)
        update()
      },
      start + 3100 - Date.now() - offset,
    )
    return () => {
      clearInterval(interval)
      clearTimeout(finish)
    }
  }, [start, offset])
  useEffect(() => {
    if (!start) return
    const ctx = audio.current
    const timers: number[] = [],
      tones: OscillatorNode[] = []
    for (const ms of [-3000, -2000, -1000, 0, 3000, 3180, 3360]) {
      const delay = start + ms - Date.now() - offset
      if (delay < 0) continue
      if (buzz && (ms === 0 || ms === 3000))
        timers.push(window.setTimeout(() => navigator.vibrate(100), delay))
      if (!sound || !ctx || ctx.state !== 'running') continue
      const osc = ctx.createOscillator(),
        gain = ctx.createGain(),
        when = ctx.currentTime + delay / 1000
      osc.frequency.value = ms < 0 ? 440 : ms === 0 ? 660 : ms === 3000 ? 523 : ms === 3180 ? 659 : 784
      gain.gain.setValueAtTime(0.0001, when)
      gain.gain.exponentialRampToValueAtTime(0.09, when + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.33)
      osc.connect(gain).connect(ctx.destination)
      osc.start(when)
      osc.stop(when + 0.35)
      tones.push(osc)
    }
    return () => {
      timers.forEach(clearTimeout)
      tones.forEach((o) => o.disconnect())
    }
  }, [sound, buzz, start, offset])
  const elapsed = start ? Math.max(tick, Date.now() + offset) - start : 0
  const arrived = !!start && elapsed >= 3000
  const flying = !!start && elapsed >= 0 && !arrived
  return (
    <>
      {start && (
        <div
          style={transferStyle(room) as React.CSSProperties}
          className={'transfer' + (flying ? ' flying' : '')}
          role="status"
        >
          <span>
            {arrived
              ? result
                ? 'Your incoming gift'
                : 'Round complete'
              : flying
                ? 'Gifts in flight'
                : 'Starting in ' + Math.ceil(-elapsed / 1000)}
          </span>
          <div>
            {!!incoming && (
              <img
                src={
                  elapsed >= 1500
                    ? incoming?.photo || '/gift-mascot.webp'
                    : self.photo || '/gift-mascot.webp'
                }
                alt=""
                style={
                  flying
                    ? {
                        animationDelay: -Math.max(0, Date.now() + offset - start) + 'ms',
                        animationPlayState: 'paused',
                      }
                    : undefined
                }
              />
            )}
            <strong>
              {result ? (arrived || elapsed >= 1500 ? result.gift : self.gift) : 'Spectator view'}
            </strong>
          </div>
          {result && arrived && (
            <p>
              From {result.giver} ·{' '}
              {[incoming?.category, incoming?.condition].filter(Boolean).join(' · ')}
            </p>
          )}
          <small>Visual exchange only. Confirm physical receipt separately.</small>
        </div>
      )}
      <div className="feedback">
        {typeof AudioContext !== 'undefined' && (
          <button
            className="btn small outline"
            aria-pressed={sound}
            onClick={async () => {
              if (sound) {
                setSound(false)
                return
              }
              try {
                const ctx = (audio.current ??= new AudioContext())
                await ctx.resume()
                setSound(ctx.state === 'running')
              } catch {
                setNotice('Sound unavailable on this device.')
              }
            }}
          >
            {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}Sound {sound ? 'on' : 'off'}
          </button>
        )}
        {typeof navigator.vibrate === 'function' && (
          <button className="btn small outline" aria-pressed={buzz} onClick={() => setBuzz(!buzz)}>
            <Vibrate size={16} />
            Vibration {buzz ? 'on' : 'off'}
          </button>
        )}
        {notice && <small>{notice}</small>}
      </div>
    </>
  )
}
