import type { SupabaseClient } from '@supabase/supabase-js'
import type { Step, Stand } from './model'
import type { Plaza } from './room'

export function plazaClient(
  client: SupabaseClient,
  remember?: (code: string, until: number) => void,
): Plaza {
  const photos = new Map<string, { url: string; until: number }>()
  async function loadPhotos(stream: string, person: Stand) {
    const remember = async (id: string, load: () => Promise<string>) => {
      const cached = photos.get(id)
      if (cached && cached.until > Date.now()) return cached.url
      const url = await load()
      if (url) photos.set(id, { url, until: Date.now() + 240000 })
      if (photos.size > 200) photos.delete(photos.keys().next().value!)
      return url
    }
    if (person.image)
      person.photo = await remember(person.image, async () => {
        const { data } = await client.rpc('giftloop_room_image', {
          channel_id: stream,
          stand: person.id,
          token: person.image,
        })
        return typeof data === 'string' && data.startsWith('data:image/jpeg;base64,') ? data : ''
      })
    if (person.avatarPath)
      person.avatar = await remember(person.avatarPath, async () => {
        const { data } = await client.storage.from('giftloop').createSignedUrl(person.avatarPath!, 300)
        return data?.signedUrl ?? ''
      })
  }
  async function request(op: string, args: object = {}) {
    const { data, error } = await client.rpc('giftloop_room', { op, args: { ...args, village: 2 } })
    if (error) throw new Error(error.message)
    if (data?.joinRequired) throw new Error('Join this room first.')
    if (data?.stream)
      await Promise.all(data.people.map((p: Stand) => loadPhotos(data.stream, p).catch(() => {})))
    return data
  }
  return {
    async walk(stream, x, z, heading) {
      const { data, error } = await client.rpc('giftloop_walk', {
        channel_id: stream,
        px: x,
        pz: z,
        facing: heading,
      })
      if (error) throw Error(error.message)
      return !!data
    },
    steps(stream, receive, crowded) {
      if (crowded) {
        let stopped = false,
          timer = 0,
          cursor = 0
        async function poll() {
          if (!document.hidden) {
            const { data } = await client.rpc('giftloop_walkers', {
              channel_id: stream,
              since_stamp: Math.max(0, cursor - 1000),
            })
            if (stopped) return
            for (const step of data || []) {
              cursor = Math.max(cursor, step.stamp)
              receive(step)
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
      const channel = client
        .channel('village-' + crypto.randomUUID())
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'giftloop_steps', filter: 'stream=eq.' + stream },
          (event) => {
            if (event.eventType !== 'DELETE') receive(event.new as Step)
          },
        )
        .subscribe()
      return () => {
        void client.removeChannel(channel)
      }
    },
    async list() {
      return (await request('list')).rooms
    },
    async request(op, args) {
      const room = await request(op, args)
      if (op === 'join' || op === 'create') remember?.(room.code, room.expires)
      if (room.left && 'code' in args) remember?.(String(args.code), 0)
      return room
    },
    listen(uid, refresh) {
      const channel = client
        .channel('plaza-' + crypto.randomUUID())
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'giftloop_plaza',
            filter: 'id=eq.' + uid,
          },
          refresh,
        )
        .subscribe((state) => {
          if (state === 'SUBSCRIBED') refresh()
        })
      return () => {
        void client.removeChannel(channel)
      }
    },
  }
}
