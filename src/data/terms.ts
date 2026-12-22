import { conditions } from './categories'
import { sameCity } from './matching'
import type { Listing } from './types'

export type Terms = {
  brand?: string
  colour?: string
  size?: string
  value?: number
  area?: string
  when?: string
  expires?: number
  minimum?: number
  maximum?: number
  quality?: string
  avoid?: string[]
  local?: boolean
}
export function compatible(
  a: Pick<Listing, 'terms'>,
  b: Pick<Listing, 'terms' | 'category' | 'condition'>,
  now = Date.now(),
) {
  const x = a.terms ?? {},
    y = b.terms ?? {}
  if ((x.expires && x.expires <= now) || (y.expires && y.expires <= now)) return false
  if (x.avoid?.includes(b.category)) return false
  if (x.quality && conditions.indexOf(b.condition) > conditions.indexOf(x.quality)) return false
  if (x.minimum != null && (y.value == null || y.value < x.minimum)) return false
  if (x.maximum != null && (y.value == null || y.value > x.maximum)) return false
  if (x.local && !sameCity(x.area ?? '', y.area ?? '')) return false
  return !x.when || !y.when || x.when === y.when
}

export function termsFrom(form: FormData): Terms {
  const text = (k: string) => String(form.get(k) ?? '').trim() || undefined
  const num = (k: string) => (text(k) ? Number(text(k)) : undefined)
  const terms = {
    brand: text('brand'),
    colour: text('colour'),
    size: text('size'),
    area: text('area'),
    value: num('value'),
    when: text('when'),
    expires: text('expires') ? new Date(text('expires')!).getTime() : undefined,
    minimum: num('minimum'),
    maximum: num('maximum'),
    quality: text('quality'),
    avoid: form.getAll('avoid').map(String),
    local: form.has('local'),
  }
  if (terms.expires && terms.expires <= Date.now()) throw Error('Choose a future expiration time.')
  if ((terms.minimum ?? 0) > (terms.maximum ?? Infinity)) throw Error('Check your value range.')
  if (terms.local && !terms.area) throw Error('Enter an exchange area for same-city matching.')
  return terms
}
