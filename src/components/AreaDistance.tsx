import { locate } from '../geo/areas'
export default function AreaDistance({ from, to }: { from: string; to: string }) {
  const a = locate(from),
    b = locate(to)
  if (!a || !b) return null
  const rad = Math.PI / 180
  const [lat, lon] = a.point
  const [y, x] = b.point
  const h =
    Math.sin(((lat - y) * rad) / 2) ** 2 +
    Math.cos(lat * rad) * Math.cos(y * rad) * Math.sin(((lon - x) * rad) / 2) ** 2
  const km = 12742 * Math.asin(Math.sqrt(Math.min(1, h)))
  return (
    <p className="text-sm muted">
      {km < 1 ? 'Same general area' : 'About ' + Math.round(km) + ' km between area centres'} · {a.name}{' '}
      / {b.name}
    </p>
  )
}
