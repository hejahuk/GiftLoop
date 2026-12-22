import type { SupabaseClient } from '@supabase/supabase-js'
import type { Plaza } from './room'

export function plazaClient(
  client: SupabaseClient,
  remember?: (code: string, until: number) => void,
): Plaza {
  async function request(op: string, args: object = {}) {
    const { data, error } = await client.rpc('giftloop_room', { op, args })
    if (error) throw new Error(error.message)
    return data
  }
  return {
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
