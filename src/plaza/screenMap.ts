import type { Room } from './room'
export type ScreenPoint = { x: number; y: number; angle: number }
export type Screens = Record<string, ScreenPoint>

export function marker(id: string) {
  return 'GLV-' + id.replaceAll('-', '').slice(0, 12)
}
export function direction(origin?: ScreenPoint, dest?: ScreenPoint) {
  if (!origin || !dest || Math.hypot(dest.x - origin.x, dest.y - origin.y) < 0.025) return
  const a = Math.atan2(dest.y - origin.y, dest.x - origin.x) - origin.angle
  return { x: Math.round(Math.cos(a) * 120) + 'vmax', y: Math.round(Math.sin(a) * 120) + 'vmax' }
}
export function transferStyle(room: Room) {
  const points = room.alignment ?? {}
  const other = room.people.find((p) => room.from[p.id] === room.me)?.id
  const send = direction(points[room.me], points[other ?? ''])
  const receive = direction(points[room.me], points[room.from[room.me]])
  return {
    '--send-x': send?.x ?? '110vw',
    '--send-y': send?.y ?? '0px',
    '--get-x': receive?.x ?? '-110vw',
    '--get-y': receive?.y ?? '0px',
  }
}
