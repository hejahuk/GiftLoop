// GeoNames CC BY 4.0, filtered by scripts/map-cities.py. Everything stays
// on-device. No profile location strings are passed to a geocoder or tile provider.
import raw from './cities.txt?raw'

type Point = [number, number]
export type Area = { name: string; point: Point }
const cities = new Map<string, Point>()
for (const row of raw.trim().split('\n')) {
  const [name, point] = row.split('|')
  const [lat, lon] = point.split(',').map(Number)
  cities.set(name, [lat, lon])
}
const regions: Record<string, Point> = {
  Singapore: [1.35, 103.82],
  'San Francisco': [37.77, -122.42],
  Oakland: [37.8, -122.27],
  'New York': [40.71, -74.01],
  London: [51.51, -0.13],
  'Kuala Lumpur': [3.14, 101.69],
}
const districts: Record<string, Record<string, Point>> = {
  'San Francisco': {
    'Mission District': [37.76, -122.42],
    SoMa: [37.78, -122.4],
    'Noe Valley': [37.75, -122.43],
  },
  Singapore: {
    'Ang Mo Kio': [1.37, 103.85],
    'Jurong East': [1.33, 103.74],
    'Jurong West': [1.35, 103.7],
    Tampines: [1.35, 103.94],
    Bedok: [1.32, 103.93],
    Woodlands: [1.44, 103.79],
    Punggol: [1.4, 103.9],
    Sengkang: [1.39, 103.89],
    Orchard: [1.3, 103.83],
    Queenstown: [1.3, 103.8],
    Clementi: [1.32, 103.76],
    Bishan: [1.35, 103.85],
    'Toa Payoh': [1.33, 103.85],
    'Bukit Batok': [1.35, 103.75],
    Changi: [1.36, 103.99],
    Yishun: [1.43, 103.84],
    'Pasir Ris': [1.37, 103.95],
    Serangoon: [1.35, 103.87],
  },
}
export function locate(location: string): Area | undefined {
  const parts = location
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .split(',')
    .map((p) => p.trim())
  const parent = Object.keys(regions).find((k) => parts.includes(k.toLowerCase()))
  if (parent) {
    const area = Object.keys(districts[parent] ?? {}).find((k) => parts.includes(k.toLowerCase()))
    return area
      ? { name: area, point: districts[parent][area] }
      : { name: parent, point: regions[parent] }
  }
  for (const part of parts) {
    const point = cities.get(part)
    if (point) return { name: part.replace(/(^| )\S/g, (s) => s.toUpperCase()), point }
  }
}
