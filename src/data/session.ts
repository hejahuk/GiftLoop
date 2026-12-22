import type { Session } from '@supabase/supabase-js'

export function sessionOptions(projectUrl: string, secureContext: boolean, native: boolean) {
  if (native || !secureContext) {
    return { persistSession: false }
  }

  const tabKey = 'giftloop:session:' + new URL(projectUrl).origin
  // Supabase also uses storageKey for cross-tab auth broadcasts. Isolate those
  // per client so two tabs can still test swaps as different people.
  const storageKey = 'giftloop:' + crypto.randomUUID()
  const memory = new Map<string, string>()
  // Joining a room opts this guest into reload recovery in the same secure tab.
  // The allow-list expires with the room and never includes a provider token.
  const roomsKey = tabKey + ':rooms'
  let rooms: Record<string, number> = {}
  function prune() {
    rooms = Object.fromEntries(Object.entries(rooms).filter(([, until]) => until > Date.now()))
    if (Object.keys(rooms).length) sessionStorage.setItem(roomsKey, JSON.stringify(rooms))
    else sessionStorage.removeItem(roomsKey)
    return Object.keys(rooms).length > 0
  }
  try {
    const saved = sessionStorage.getItem(tabKey)
    rooms = JSON.parse(sessionStorage.getItem(roomsKey) ?? '{}')
    const canResume = prune()
    if (saved) {
      if (!JSON.parse(saved).user?.is_anonymous || canResume) memory.set(storageKey, saved)
      else sessionStorage.removeItem(tabKey)
    }
  } catch {
    // Keep the in-memory session when the browser blocks site storage.
    return { persistSession: false }
  }

  return {
    rememberRoom(code: string, until: number) {
      try {
        const raw = memory.get(storageKey)
        if (!raw) return
        const session: Session = JSON.parse(raw)
        if (!session.user?.is_anonymous) return
        rooms[code] = until
        delete session.provider_token
        delete session.provider_refresh_token
        if (prune()) sessionStorage.setItem(tabKey, JSON.stringify(session))
        else sessionStorage.removeItem(tabKey)
      } catch {
        /* Reconnect over the active session if storage is unavailable. */
      }
    },
    persistSession: true,
    storageKey,
    storage: {
      getItem(key: string) {
        return memory.get(key) ?? null
      },
      setItem(key: string, value: string) {
        memory.set(key, value)
        // PKCE verifiers, ordinary guest identities and Google provider tokens stay in memory.
        if (key !== storageKey) return
        const session: Session = JSON.parse(value)
        if (!session.user?.is_anonymous) {
          rooms = {}
          sessionStorage.removeItem(roomsKey)
        }
        if ((session.user?.is_anonymous && !prune()) || !session.user?.id) {
          sessionStorage.removeItem(tabKey)
          return
        }
        delete session.provider_token
        delete session.provider_refresh_token
        try {
          sessionStorage.setItem(tabKey, JSON.stringify(session))
        } catch {
          // If quota is exhausted, avoid restoring stale credentials on refresh.
          sessionStorage.removeItem(tabKey)
        }
      },
      removeItem(key: string) {
        memory.delete(key)
        if (key === storageKey) {
          rooms = {}
          sessionStorage.removeItem(tabKey)
          sessionStorage.removeItem(roomsKey)
        }
      },
    },
  }
}
