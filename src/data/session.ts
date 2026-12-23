export type SessionPolicy = {
  persistInTab: boolean
  shouldResumeGuest: () => boolean
  rememberRoom: (code: string, until: number) => void
  clearRooms: () => void
}

export function sessionOptions(projectId: string, secureContext: boolean, native: boolean): SessionPolicy {
  if (native || !secureContext) {
    return {
      persistInTab: false,
      shouldResumeGuest: () => false,
      rememberRoom: () => {},
      clearRooms: () => {},
    }
  }

  const roomsKey = `giftloop:firebase:${projectId}:rooms`
  let rooms: Record<string, number> = {}

  function readRooms(): Record<string, number> {
    try {
      const parsed = JSON.parse(sessionStorage.getItem(roomsKey) ?? '{}')
      if (!parsed || typeof parsed !== 'object') return {}
      return parsed as Record<string, number>
    } catch {
      return {}
    }
  }

  function prune(): boolean {
    const now = Date.now()
    rooms = Object.fromEntries(Object.entries(rooms).filter(([, until]) => until > now))
    try {
      if (Object.keys(rooms).length) sessionStorage.setItem(roomsKey, JSON.stringify(rooms))
      else sessionStorage.removeItem(roomsKey)
    } catch {
      return false
    }
    return Object.keys(rooms).length > 0
  }

  try {
    // Verify sessionStorage is accessible.
    sessionStorage.getItem(roomsKey)
    rooms = readRooms()
    prune()
  } catch {
    return {
      persistInTab: false,
      shouldResumeGuest: () => false,
      rememberRoom: () => {},
      clearRooms: () => {},
    }
  }

  return {
    persistInTab: true,
    shouldResumeGuest() {
      rooms = readRooms()
      return prune()
    },
    rememberRoom(code: string, until: number) {
      rooms = readRooms()
      if (until > Date.now()) rooms[code] = until
      else delete rooms[code]
      prune()
    },
    clearRooms() {
      rooms = {}
      try {
        sessionStorage.removeItem(roomsKey)
      } catch {
        /* ignore storage failures */
      }
    },
  }
}
