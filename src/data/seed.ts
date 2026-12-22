import type { Listing, Match, Profile, Snapshot } from './types'
import { matchId } from './matching'

export function createSeed(): Snapshot {
  const now = Date.now()
  const ago = (hours: number) => now - hours * 3600000
  const person = (id: string, name: string, location: string): Profile => ({
    id,
    name,
    location,
    photo: '/images/' + id + '.jpg',
    notifyMatches: true,
    notifyMessages: true,
  })
  const profiles = [
    person('min', 'Min Khant', 'Mission District, San Francisco'),
    person('alice', 'Alice Chen', 'Noe Valley, San Francisco'),
    person('sam', 'Sam Rivera', 'Downtown, Oakland'),
    person('mia', 'Mia Park', 'SoMa, San Francisco'),
  ]
  const item = (
    id: string,
    ownerId: string,
    hours: number,
    name: string,
    category: string,
    condition: string,
    wants: string[],
    description: string,
  ): Listing => ({
    id,
    ownerId,
    name,
    category,
    condition,
    wants,
    description,
    photo:
      '/images/' +
      id +
      (['bottle', 'camera', 'backpack', 'headphones', 'plant', 'books'].includes(id)
        ? '.webp'
        : '.jpg'),
    createdAt: ago(hours),
    updatedAt: ago(hours),
    status: 'active',
  })
  const listings = [
    item(
      'guitar',
      'mia',
      2,
      'Acoustic Guitar',
      'Guitar',
      'Good',
      ['Record player', 'Musical instrument'],
      'Full-size acoustic guitar with a warm tone. A few small marks near the bridge. Comes with a soft case.',
    ),
    item(
      'shoes',
      'sam',
      6,
      'Red Running Shoes',
      'Shoes',
      'Like new',
      ['Sports gear', 'Bag'],
      'US size 9. Tried indoors and a little too small for me.',
    ),
    item(
      'skateboard',
      'alice',
      9,
      'Street Skateboard',
      'Skateboard',
      'Good',
      ['Helmet', 'Shoes', 'Camera'],
      'A smooth ride with new bearings. Some wear on the deck.',
    ),
    item(
      'laptop',
      'mia',
      15,
      'Silver Laptop',
      'Laptop',
      'Good',
      ['Monitor', 'Tablet'],
      'A lightweight laptop for everyday browsing. Includes the charger.',
    ),

    item(
      'bottle',
      'min',
      5,
      'Insulated Water Bottle',
      'Water bottle',
      'Like new',
      ['Headphones', 'Backpack', 'Power bank'],
      'Forest green, 24 oz stainless steel bottle. Keeps drinks cold all day. I used it twice and it has no dents or leaks.',
    ),
    item(
      'camera',
      'min',
      23,
      'Instax Mini 11',
      'Camera',
      'Good',
      ['Speaker', 'Keyboard', 'Book'],
      'A little instant camera with a matching wrist strap. A few tiny scuffs on the back, but the flash and shutter work perfectly. Film not included.',
    ),
    item(
      'backpack',
      'min',
      26,
      'Fjällräven Kånken',
      'Backpack',
      'Good',
      ['Laptop', 'Camera', 'Sunglasses', 'Watch'],
      'Classic red 16 L daypack with a front zip pocket. Slight wear on the bottom corners. All zippers work smoothly.',
    ),
    item(
      'headphones',
      'min',
      50,
      'Over-Ear Headphones',
      'Headphones',
      'Like new',
      ['Vinyl record', 'Tablet', 'Camera'],
      'Soft ear cushions and an adjustable headband. Only used indoors. Charging cable included.',
    ),
    item(
      'plant',
      'min',
      74,
      'Monstera Plant',
      'Plant',
      'Good',
      ['Desk lamp', 'Coffee maker'],
      'Healthy monstera in a white ceramic pot. Loves bright, indirect light. The pot comes with the plant.',
    ),
    item(
      'books',
      'min',
      120,
      'Hardcover Book Set',
      'Book',
      'Good',
      ['Board game', 'Puzzle', 'Plant'],
      'Four hardcover novels to pass on to the next reader. Clean pages and no annotations. Swapping as a set.',
    ),
    item(
      'sony',
      'alice',
      8,
      'Wireless Headphones',
      'Headphones',
      'Like new',
      ['Water bottle', 'Keyboard', 'Book'],
      'Comfortable black Bluetooth headphones. I get about 20 hours of playback per charge. Comes with a charging cable and pouch.',
    ),
    item(
      'speaker',
      'sam',
      11,
      'JBL Portable Speaker',
      'Speaker',
      'Good',
      ['Camera', 'Skateboard'],
      'Water-resistant black Bluetooth speaker with punchy bass. A little wear on the ends from picnics.',
    ),
    item(
      'bicycle',
      'min',
      270,
      'City Bike',
      'Bicycle',
      'Good',
      ['Record player'],
      'Single-speed commuter bike with a lightweight frame. Medium size. Recently serviced.',
    ),
    item(
      'player',
      'mia',
      290,
      'Vinyl Record Player',
      'Record player',
      'Good',
      ['Bicycle'],
      'Two-speed turntable with a fresh needle. Includes the power adapter.',
    ),
    item(
      'watch',
      'min',
      320,
      'White Smartwatch',
      'Smartwatch',
      'Like new',
      ['Keyboard'],
      'White sports watch with two straps and a charger.',
    ),
    item(
      'keyboard',
      'sam',
      400,
      'Wireless Keyboard',
      'Keyboard',
      'Good',
      ['Smartwatch'],
      'Compact Bluetooth keyboard in great working order.',
    ),
    item(
      'mug',
      'min',
      500,
      'Ceramic Mug',
      'Mug',
      'New',
      ['Desk lamp'],
      'Handmade ceramic coffee mug in warm white.',
    ),
    item(
      'lamp',
      'alice',
      560,
      'Black Desk Lamp',
      'Desk lamp',
      'Like new',
      ['Mug'],
      'Adjustable lamp with a warm LED bulb.',
    ),
  ]
  const swap = (
    a: string,
    b: string,
    hours: number,
    status: Match['status'],
    accepted: string[],
  ): Match => {
    const id = matchId(a, b)
    const pair = [a, b].sort() as [string, string]
    const items = pair.map((key) => listings.find((i) => i.id === key)!)
    if (status !== 'pending')
      items.forEach((i) => {
        i.status = status === 'confirmed' ? 'reserved' : 'swapped'
        i.swapId = id
      })
    return {
      id,
      itemIds: pair,
      userIds: [items[0].ownerId, items[1].ownerId],
      status,
      accepted,
      createdAt: ago(hours),
      updatedAt: ago(hours),
    }
  }
  const matches = [
    swap('bottle', 'sony', 5, 'pending', ['alice']),
    swap('camera', 'speaker', 11, 'pending', []),
    swap('bicycle', 'player', 48, 'confirmed', ['mia', 'min']),
    swap('watch', 'keyboard', 240, 'completed', ['min', 'sam']),
    swap('mug', 'lamp', 460, 'completed', ['alice', 'min']),
  ]
  const message = (id: string, index: number, senderId: string, hours: number, text: string) => ({
    id,
    matchId: matches[index].id,
    senderId,
    text,
    createdAt: ago(hours),
    photo: '',
  })
  return {
    uid: 'min',
    profiles,
    listings,
    matches,
    ratings: [
      { matchId: matches[3].id, fromId: 'sam', toId: 'min', stars: 5 },
      { matchId: matches[4].id, fromId: 'alice', toId: 'min', stars: 5 },
      { matchId: matches[4].id, fromId: 'min', toId: 'alice', stars: 5 },
    ],
    messages: [
      message(
        'm1',
        0,
        'alice',
        0.2,
        'Hey Min! I’d love to swap my headphones for your bottle. Are you free this weekend?',
      ),
      message('m2', 2, 'mia', 27, 'How about meeting outside the main library on Saturday?'),
      message('m3', 2, 'min', 26, 'Sounds good! I’ll bring the bike at 11.'),
    ],
  }
}
