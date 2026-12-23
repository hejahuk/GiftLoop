import { useCallback, useEffect, useRef, useState } from 'react'
import { readableError, useApp } from '../state'
import { useAction } from '../components/Common'
import type { Action, Plaza, Room } from './room'

export function useRoom(api: Plaza, code: string) {
  const { data, go } = useApp()
  const [room, setRoom] = useState<Room>()
  const [warning, setWarning] = useState('')
  const [loading, setLoading] = useState(true)
  const [offset, setOffset] = useState(0)
  const active = useRef(false)
  const latest = useRef(0)
  const clock = useRef(Infinity)
  const { busy, run, error, setError } = useAction()
  const request = useCallback(
    async (action: Action, body: object = {}) => {
      const version = ++latest.current
      const before = Date.now()
      const response = await api.request(action, { code, ...body })
      if (!active.current) return
      if ('left' in response) {
        active.current = false
        go('live')
        return
      }
      const elapsed = Date.now() - before
      if (elapsed < clock.current) {
        clock.current = elapsed
        setOffset(response.time - before - elapsed / 2)
      }
      setRoom((old) =>
        old &&
        (old.revision > response.revision ||
          (old.revision === response.revision && old.time > response.time))
          ? old
          : response,
      )
      if (version === latest.current) setWarning('')
    },
    [api, code, go],
  )
  // App navigation is recreated on every catalog refresh. Keep the subscription stable.
  const activeRequest = useRef(request)
  useEffect(() => {
    activeRequest.current = request
  }, [request])
  const connected = !!room
  const crowded = (room?.people.length ?? 0) > 8
  useEffect(() => {
    active.current = true
    let disposed = false,
      inFlight = false,
      again = false
    async function refresh() {
      if (disposed || !active.current || document.hidden) return
      if (inFlight) {
        again = true
        return
      }
      inFlight = true
      try {
        await activeRequest.current('get')
      } catch (e) {
        if (disposed || !active.current) return
        const message = readableError(e)
        if (/Join this room|unavailable|removed from/.test(message)) {
          setRoom(undefined)
          if (!message.startsWith('Join')) setWarning(message)
        } else setWarning('Reconnecting to the room… ' + message)
      } finally {
        inFlight = false
        if (!disposed) setLoading(false)
        if (again) {
          again = false
          void refresh()
        }
      }
    }
    void refresh()
    // Coalesce bursts of joins and picks before requesting another full town snapshot.
    let queued = 0
    function notify() {
      if (!crowded) return void refresh()
      if (!queued)
        queued = window.setTimeout(() => {
          queued = 0
          void refresh()
        }, 800)
    }
    const stop = connected ? api.listen(data.uid, notify) : undefined
    const interval = setInterval(refresh, connected ? 4000 : 18000)
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active.current = false
      disposed = true
      clearInterval(interval)
      window.clearTimeout(queued)
      stop?.()
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [api, code, connected, crowded, data.uid])
  const send = (action: Action, body: object = {}) =>
    run(async () => {
      await request(action, { ...body, plan: room?.plan })
    })
  return { room, warning, busy, error, offset, send, loading, setError }
}
