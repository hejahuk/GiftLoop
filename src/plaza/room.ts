import type { Network, Theme, Step } from './model'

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
    alignment?: import('./screenMap').Screens
    stream: string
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
  | 'arrange'
  | 'align'
export type Plaza = {
  walk: (
    stream: string,
    x: number,
    z: number,
    heading: number,
    gesture?: Step['gesture'],
  ) => Promise<boolean>
  steps: (stream: string, receive: (step: Step, live: boolean) => void, crowded: boolean) => () => void
  list: () => Promise<Summary[]>
  request: (action: Action, args: object) => Promise<Room | { left: true }>
  listen: (uid: string, refresh: () => void) => () => void
}
