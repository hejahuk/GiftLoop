import { collection, doc, onSnapshot, type Firestore } from 'firebase/firestore'
import { roomAction, roomImage, walk, walkers } from '../data/backend/plaza'
import type { Store } from '../data/backend/store'
import type { Step, Stand } from './model'
import type { Plaza, Room, Summary } from './room'

export function plazaClient(
  store: Store,
  db: Firestore,
  getUid: () => string,
  signUrl: (path: string) => Promise<string>,
  remember?: (code: string, until: number) => void,
): Plaza {
  const photos = new Map<string, { url: string; until: number }>()

  async function loadPhotos(stream: string, person: Stand) {
    const cachePhoto = async (id: string, load: () => Promise<string>) => {
      const cached = photos.get(id)
      if (cached && cached.until > Date.now()) return cached.url
      const url = await load()
      if (url) photos.set(id, { url, until: Date.now() + 240_000 })
      if (photos.size > 200) photos.delete(photos.keys().next().value!)
      return url
    }
    if (person.image) {
      person.photo = await cachePhoto(person.image, async () => {
        const data = await roomImage(store, getUid(), stream, person.id, person.image!)
        return typeof data === 'string' && data.startsWith('data:image/jpeg;base64,') ? data : ''
      })
    }
    if (person.avatarPath) {
      person.avatar = await cachePhoto(person.avatarPath, async () => signUrl(person.avatarPath!))
    }
  }

  async function request(op: string, args: object = {}) {
    const data = (await roomAction(store, getUid(), op, { ...args, village: 2 })) as Record<string, unknown>
    if (data?.joinRequired) throw new Error('Join this room first.')
    if (data?.stream && Array.isArray(data.people)) {
      await Promise.all(
        (data.people as Stand[]).map((p) => loadPhotos(String(data.stream), p).catch(() => {})),
      )
    }
    return data
  }

  return {
    async walk(stream, x, z, heading, gesture) {
      return walk(store, getUid(), stream, x, z, heading, gesture)
    },
    steps(stream, receive, crowded) {
      let initial = true
      if (crowded) {
        let stopped = false
        let timer = 0
        let cursor = 0
        async function poll() {
          if (!document.hidden) {
            try {
              const steps = await walkers(store, getUid(), stream, Math.max(0, cursor - 1000))
              if (stopped) return
              for (const step of steps) {
                cursor = Math.max(cursor, step.stamp)
                receive(step, !initial)
              }
              initial = false
            } catch {
              /* retry on next interval */
            }
          }
          if (!stopped) timer = window.setTimeout(poll, 750)
        }
        void poll()
        return () => {
          stopped = true
          window.clearTimeout(timer)
        }
      }
      return onSnapshot(
        collection(db, 'room_steps', stream, 'seats'),
        (snap) => {
          for (const change of snap.docChanges()) {
            if (change.type !== 'removed') receive(change.doc.data() as Step, !initial)
          }
          initial = false
        },
        () => {
          /* snapshot polling recovers missed live updates */
        },
      )
    },
    async list() {
      const data = await request('list')
      return (data.rooms as Summary[]) ?? []
    },
    async request(op, args) {
      const room = (await request(op, args)) as Room | { left: true }
      if ('code' in room && (op === 'join' || op === 'create')) {
        remember?.(room.code, room.expires)
      }
      if ('left' in room && 'code' in args) {
        remember?.(String((args as { code: unknown }).code), 0)
      }
      return room
    },
    listen(uid, refresh) {
      return onSnapshot(
        doc(db, 'signals_plaza', uid),
        () => refresh(),
        () => {},
      )
    },
  }
}
