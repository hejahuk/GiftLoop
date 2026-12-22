import type { Listing } from './types'

// Public display content only. Auth identities and permissions come from Supabase.
export const demoProfiles = [
  {
    username: 'emma',
    name: 'Emma Tan',
    title: 'Insulated Water Bottle',
    category: 'Water bottle',
    condition: 'Like new',
    description:
      'A reusable insulated stainless steel water bottle received as a Christmas gift. Never used.',
    wants: ['Headphones', 'Backpack', 'Power bank'],
  },
  {
    username: 'alex',
    name: 'Alex Lim',
    title: 'Wireless Headphones',
    category: 'Headphones',
    condition: 'Excellent',
    description: 'Wireless over-ear headphones with excellent sound quality and original packaging.',
    wants: ['Water bottle', 'Coffee mug', 'Umbrella'],
  },
  {
    username: 'priya',
    name: 'Priya Sharma',
    title: 'Everyday Backpack',
    category: 'Backpack',
    condition: 'Like new',
    description:
      'A stylish everyday backpack with multiple compartments. Received as a gift but already owns one.',
    wants: ['Power bank', 'Wireless mouse', 'Notebook'],
  },
  {
    username: 'daniel',
    name: 'Daniel Lee',
    title: 'Portable Power Bank',
    category: 'Power bank',
    condition: 'Excellent',
    description: 'A compact 10,000 mAh portable charger, perfect for everyday travel.',
    wants: ['Backpack', 'Travel bag', 'Headphones'],
  },
].map((profile) => ({
  ...profile,
  avatar: '/presenters/' + profile.username + '-avatar.jpg',
  photo: '/presenters/' + profile.username + '-item.jpg',
}))

// A presenter can post a different item once the starter is committed.
// Never auto-publish on login, refresh or a Fresh Start reset.
export const nextSamples: Record<
  string,
  Pick<(typeof demoProfiles)[number], 'title' | 'category' | 'photo' | 'wants' | 'description'>
> = {
  emma: {
    title: 'Acoustic Guitar',
    category: 'Guitar',
    photo: '/images/guitar.jpg',
    wants: ['Watch', 'Book', 'Record player'],
    description: 'A full-size acoustic guitar with a warm tone. Includes a soft case.',
  },
  alex: {
    title: 'Compact Wireless Keyboard',
    category: 'Keyboard',
    photo: '/images/keyboard.jpg',
    wants: ['Speaker', 'Mouse', 'Coffee mug'],
    description: 'A slim white keyboard for a small desk. Clean keys and a compact layout.',
  },
  priya: {
    title: 'JBL Portable Speaker',
    category: 'Speaker',
    photo: '/images/speaker.jpg',
    wants: ['Keyboard', 'Camera', 'Book'],
    description: 'A portable Bluetooth speaker with a fabric cover. Easy to carry to the park.',
  },
  daniel: {
    title: 'White Sport Watch',
    category: 'Watch',
    photo: '/images/watch.jpg',
    wants: ['Skateboard', 'Desk lamp', 'Notebook'],
    description: 'A lightweight watch with a round face and a white strap. Fits a small wrist.',
  },
}

export function availableSample(
  username: string | null | undefined,
  items: Pick<Listing, 'category' | 'status'>[],
) {
  const starter = demoProfiles.find((person) => person.username === username)
  if (!starter || items.some((i) => i.status === 'active')) return
  if (!items.length) return starter
  const next = nextSamples[starter.username]
  if (next && !items.some((i) => i.category === next.category))
    return { ...next, condition: 'Excellent' }
}
