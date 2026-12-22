import type { Network, Theme } from './model'

export type Summary = {
  code: string
  title: string
  theme: Theme
  capacity: number
  listed: boolean
  joined: boolean
  total: number
}
export type Round = { time: number; results: { name: string; gift: string; giver: string }[] }
export type Room = Network &
  Omit<Summary, 'joined' | 'total'> & {
    host: string
    me: string
    revision: number
    plan: number
    start: number | null
    time: number
    expires: number
    history: Round[]
  }
export type Action =
  | 'create'
  | 'join'
  | 'get'
  | 'offer'
  | 'pick'
  | 'ready'
  | 'start'
  | 'leave'
  | 'close'
  | 'kick'
  | 'reset'
  | 'visibility'
export type Plaza = {
  list: () => Promise<Summary[]>
  request: (action: Action, args: object) => Promise<Room | { left: true }>
  listen: (uid: string, refresh: () => void) => () => void
}
