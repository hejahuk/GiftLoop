import type { Session } from '@supabase/supabase-js'

export function sessionOptions(projectUrl: string, hostname: string, native: boolean) {
  if (native || !['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
    return { persistSession: false }
  }

  const tabKey = 'giftloop:session:' + new URL(projectUrl).origin
  // Supabase also uses storageKey for cross-tab auth broadcasts. Isolate those
  // per client so two local tabs can still test swaps as different people.
  const storageKey = 'giftloop:' + crypto.randomUUID()
  const memory = new Map<string, string>()
  try {
    const saved = sessionStorage.getItem(tabKey)
    if (saved) memory.set(storageKey, saved)
  } catch {
    // Keep the in-memory session when the browser blocks site storage.
    return { persistSession: false }
  }

  return {
    persistSession: true,
    storageKey,
    storage: {
      getItem(key: string) {
        return memory.get(key) ?? null
      },
      setItem(key: string, value: string) {
        memory.set(key, value)
        // PKCE verifiers, guest identities and Google provider tokens stay in memory.
        if (key !== storageKey) return
        const session: Session = JSON.parse(value)
        if (session.user?.is_anonymous || !session.user?.id) {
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
        if (key === storageKey) sessionStorage.removeItem(tabKey)
      },
    },
  }
}
