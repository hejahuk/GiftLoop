import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Camera, QrCode, X } from 'lucide-react'
import { marker, type Screens } from './screenMap'
import type { Room } from './room'

export function ScreenSetup({
  room,
  busy,
  save,
}: {
  room: Room
  busy: boolean
  save: (points: Screens) => void
}) {
  const [mode, setMode] = useState<'marker' | 'camera' | ''>('')
  const [error, setError] = useState('')
  const [points, setPoints] = useState<Screens>({})
  const video = useRef<HTMLVideoElement>(null)
  const ids = room.people.map((p) => p.id).join(',')
  const host = room.host === room.me
  const calibrated = room.people.filter((p) => room.alignment?.[p.id])
  const detected = room.people.filter((p) => points[p.id])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setMode('')
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])
  useEffect(() => {
    if (mode !== 'camera' || !host || room.start) return
    const target = video.current!
    let active = true,
      media: MediaStream | undefined,
      timer = 0,
      last: Screens = {}
    const stop = () => {
      media?.getTracks().forEach((t) => t.stop())
      target.srcObject = null
      clearTimeout(timer)
    }
    function close() {
      if (document.hidden) {
        stop()
        setMode('')
      }
    }
    document.addEventListener('visibilitychange', close)
    async function capture() {
      try {
        const { scanFrame } = await import('./screenScan')
        if (!active) return
        media = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        })
        if (!active) {
          stop()
          return
        }
        target.srcObject = media
        await target.play()
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        function scan() {
          if (!active) return
          try {
            const factor = 760 / Math.max(1, target.videoWidth, target.videoHeight)
            canvas.width = Math.max(1, Math.round(target.videoWidth * factor))
            canvas.height = Math.max(1, Math.round(target.videoHeight * factor))
            ctx.drawImage(target, 0, 0, canvas.width, canvas.height)
            last = scanFrame(ctx.getImageData(0, 0, canvas.width, canvas.height), ids.split(','), last)
            setPoints(last)
            timer = window.setTimeout(scan, 370)
          } catch {
            fail()
          }
        }
        scan()
      } catch {
        fail()
      }
    }
    function fail() {
      stop()
      if (active) {
        setMode('')
        setError('Camera unavailable. The regular timed transfer still works.')
      }
    }
    void capture()
    return () => {
      active = false
      stop()
      document.removeEventListener('visibilitychange', close)
    }
  }, [ids, mode, host, room.start])
  if (room.start) return null
  return (
    <details
      className="align-setup"
      onToggle={(e) => {
        if (!e.currentTarget.open) setMode('')
      }}
    >
      <summary>
        Align phone screens {calibrated.length ? '· ' + calibrated.length + ' saved' : '(optional)'}
      </summary>
      <p>
        Show a marker on each phone. The host can scan two or more phones together to send each gift
        toward its recipient. Keep the phones in place after saving. Rescan if they move.
      </p>
      <div className="flex gap-2 flex-wrap">
        <button className="btn small outline" onClick={() => setMode('marker')}>
          <QrCode size={16} />
          Show my marker
        </button>
        {host && (
          <button
            className="btn small outline"
            onClick={() => {
              setPoints({})
              setError('')
              setMode('camera')
            }}
          >
            <Camera size={16} />
            Scan screens
          </button>
        )}
      </div>
      {error && <p role="status">{error}</p>}
      {host && calibrated.length > 0 && (
        <button className="back-link" disabled={busy} onClick={() => save({})}>
          Clear alignment
        </button>
      )}
      {mode === 'marker' && (
        <div className="phone-marker" role="dialog" aria-label="Screen marker">
          <QRCodeSVG size={460} level="M" marginSize={3} value={marker(room.me)} />
          <h2>{room.people.find((p) => p.id === room.me)?.name}</h2>
          <p>
            {room.alignment?.[room.me]
              ? 'Screen aligned. Keep your phone here.'
              : 'Keep the marker facing the host camera.'}
          </p>
          <button className="btn" onClick={() => setMode('')}>
            Back to village
          </button>
        </div>
      )}
      {host && mode === 'camera' && (
        <section className="screen-scan">
          <p>
            Video stays on this device. Only relative screen positions and angles are shared with the
            room.
          </p>
          <video muted playsInline ref={video} aria-label="Camera preview" />
          <p role="status">
            {detected.length
              ? 'Detected ' + detected.map((p) => p.name).join(', ')
              : 'Looking for markers…'}
          </p>
          <div className="flex gap-2 flex-wrap">
            <button
              className="btn small"
              disabled={busy || detected.length < 2}
              onClick={() => {
                save(points)
                setMode('')
              }}
            >
              Use positions
            </button>
            <button className="btn small outline" onClick={() => setMode('')}>
              <X size={16} />
              Stop camera
            </button>
          </div>
        </section>
      )}
    </details>
  )
}
