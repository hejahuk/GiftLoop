import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ChevronRight, MapPin } from 'lucide-react'
import { locate, type Area } from '../geo/areas'
import type { Listing, Profile } from '../data/types'
import { useApp } from '../state'
import { Picture } from './Common'
import './explore-map.css'

type Entry = { item: Listing; owner: Profile }
type Pin = Area & { count: number }
function MapPanel({
  pins,
  active,
  select,
}: {
  pins: Pin[]
  active: string
  select: (name: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const controls = useRef<Map<string, L.Marker>>(new Map())
  const map = useRef<L.Map | null>(null)
  const [offline, setOffline] = useState(false)
  // Recreate bounds only when the underlying groups change, not on every snapshot.
  const locations = JSON.stringify(pins)
  useEffect(() => {
    const groups: Pin[] = JSON.parse(locations)
    const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches
    const view = L.map(host.current!, {
      zoomAnimation: motion,
      fadeAnimation: motion,
      markerZoomAnimation: motion,
      scrollWheelZoom: false,
      maxZoom: 13,
      minZoom: 1,
    })
    map.current = view
    view.attributionControl.setPrefix(false)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      noWrap: true,
    })
      .on('tileerror', () => setOffline(true))
      .addTo(view)
    view.fitBounds(
      groups.map((g) => g.point),
      { padding: [38, 48], maxZoom: 11, animate: false },
    )
    for (const { name, point, count } of groups) {
      const icon = L.divIcon({
        html: '<b><span>' + count + '</span></b>',
        className: 'area-pin',
        iconSize: [42, 46],
        iconAnchor: [21, 44],
      })
      const marker = L.marker(point, {
        icon,
        title: name + ' · ' + count + ' available',
        keyboard: true,
      }).addTo(view)
      marker.getElement()?.setAttribute('aria-label', 'See items in ' + name)
      marker.on('click', () => select(name))
      controls.current.set(name, marker)
    }
    const resize = new ResizeObserver(() => view.invalidateSize({ pan: false }))
    resize.observe(host.current!)
    return () => {
      resize.disconnect()
      controls.current.clear()
      view.remove()
      map.current = null
    }
  }, [locations, select])
  useEffect(() => {
    for (const [name, marker] of controls.current) {
      marker.getElement()?.classList.toggle('selected', active === name)
      if (active === name)
        map.current?.panInside(marker.getLatLng(), { padding: [45, 55], animate: false })
    }
  }, [active, locations])
  return (
    <>
      <div className="area-map" ref={host} role="region" aria-label="Approximate listing locations" />
      {offline && (
        <p className="text-sm muted">Some map tiles are unavailable. Choose an area below.</p>
      )}
    </>
  )
}

export default function ExploreMap({ entries }: { entries: Entry[] }) {
  const { open } = useApp()
  const groups = new Map<string, Pin>()
  const rows = entries.map(({ item, owner }) => {
    const area = locate(owner.location)
    if (area) groups.set(area.name, { ...area, count: (groups.get(area.name)?.count ?? 0) + 1 })
    return { item, area }
  })
  const [selected, select] = useState('')
  const missing = rows.some((r) => !r.area)
  const active = groups.has(selected) || (missing && selected === 'Unmapped') ? selected : ''
  const pins = [...groups.values()]
  return (
    <section className="map-explore">
      {pins.length > 0 ? (
        <MapPanel pins={pins} select={select} active={active} />
      ) : (
        <p className="notice">
          These listings don’t have a recognized area yet. You can still browse them below.
        </p>
      )}
      <p className="text-xs muted flex items-center gap-1">
        <MapPin size={14} />
        Approximate areas only · City data from{' '}
        <a className="underline" href="https://www.geonames.org/" target="_blank" rel="noreferrer">
          GeoNames
        </a>
      </p>
      <div className="area-filters">
        {['', ...groups.keys(), ...(missing ? ['Unmapped'] : [])].map((key) => (
          <button key={key} aria-pressed={active === key} onClick={() => select(key)}>
            {key || 'All areas'}
          </button>
        ))}
      </div>
      <div className="area-list">
        {rows
          .filter((r) => !active || (r.area?.name ?? 'Unmapped') === active)
          .map(({ item, area }) => (
            <button
              className="listing-choice"
              key={item.id}
              onClick={() => open({ kind: 'explore', id: item.id })}
            >
              <Picture src={item.photo} alt="" className="thumbnail" />
              <span className="min-w-0">
                <strong className="block truncate">{item.name}</strong>
                <span className="text-sm muted">
                  {area?.name ?? 'Area unavailable'} · {item.condition}
                </span>
              </span>
              <ChevronRight size={16} className="ml-auto" />
            </button>
          ))}
      </div>
    </section>
  )
}
