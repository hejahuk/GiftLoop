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

export type PersonDoc = {
  id: string
  name: string
  location: string
  photo: string
  notifyMessages: boolean
  notifyMatches: boolean
  seen: Record<string, number>
  saved: string[]
  interests: string
  meetup: string
  availability: string
  blocked: string[]
  isDemo: boolean
}

export type PublicPersonDoc = {
  id: string
  name: string
  location: string
  photo: string
  isDemo: boolean
}

export type UserPrivateDoc = {
  id: string
  seen: Record<string, number>
  saved: string[]
  interests: string
  meetup: string
  availability: string
  blocked: string[]
  notifyMessages: boolean
  notifyMatches: boolean
}

export type BlockDoc = {
  id: string
  blocker: string
  blocked: string
}

export type ItemWantsDoc = {
  itemId: string
  ownerId: string
  wantedItemIds: string[]
}

export type MediaKind = 'items' | 'profiles' | 'chats' | 'mystery'

export type MediaDoc = {
  id: string
  ownerId: string
  kind: MediaKind
  matchId?: string
  dataUrl: string
  createdAt: number
}

export type RoomImageDoc = {
  token: string
  roomCode: string
  ownerId: string
  dataUrl: string
}

export type ItemStatus = 'active' | 'reserved' | 'swapped' | 'deleted' | 'paused'

export type ItemDoc = {
  id: string
  ownerId: string
  name: string
  description: string
  condition: string
  category: string
  wants: string[]
  wantedItemIds: string[]
  photo: string
  angles: string[]
  mystery: string | null
  terms: Terms
  status: ItemStatus
  swapId: string | null
  revision: number
  isDemo: boolean
  createdAt: number
  updatedAt: number
}

export type BoxContentDoc = {
  listing: string
  ownerId: string
  name: string
  description: string
  photo: string
  openedBy: string | null
}

export type PairStatus = 'pending' | 'confirmed' | 'completed' | 'declined' | 'cancelled'

export type PairDoc = {
  id: string
  itemIds: string[]
  itemKey: string
  userIds: string[]
  status: PairStatus
  accepted: string[]
  requestedBy: string | null
  revision: number
  receipts: string[]
  arrived: string[]
  verified: string[]
  disputed: boolean
  meeting: { place: string; time: number } | null
  isDemo: boolean
  createdAt: number
  updatedAt: number
}

export type MessageDoc = {
  id: string
  matchId: string
  senderId: string
  participants: string[]
  text: string
  photo: string
  createdAt: number
}

export type RatingDoc = {
  id: string // `${matchId}_${fromId}`
  matchId: string
  fromId: string
  toId: string
  stars: number
}

export type ReportDoc = {
  id: string
  actor: string
  subject: string
  messageId: string | null
  reason: string
  filed: number
}

export type ExchangeCodeDoc = {
  id: string // `${trade}_${issuer}`
  trade: string
  issuer: string
  recipient: string
  code: string
  expiresAt: number
}

export type PlazaTheme = 'plaza' | 'winter' | 'campus' | 'party'

export type SeatDetails = {
  listing?: string
  version?: number
  category?: string
  condition?: string
  description?: string
  brand?: string
  colour?: string
  size?: string
  wanted?: string[]
  image?: string
}

export type SeatDoc = {
  seat: string
  room: string
  actor: string
  nickname: string
  gift: string
  wants: string[]
  ready: boolean
  banned: boolean
  joined: number
  seen: number
  plot: number
  details: SeatDetails
  preview: string | null
  sharePhoto: boolean
  arrange: boolean
  trade: string | null
}

export type RoundHistory = {
  time: number
  results: { name: string; gift: string; giver: string }[]
}

export type ScreenPoint = { x: number; y: number; angle: number }

export type RoomDoc = {
  code: string
  title: string
  creator: string | null
  host: string
  listed: boolean
  capacity: number
  theme: PlazaTheme
  created: number
  expires: number
  revision: number
  plan: number
  routes: Record<string, string>
  starts: number | null
  history: RoundHistory[]
  alignment: Record<string, ScreenPoint>
  stream: string
  seats: Record<string, SeatDoc>
  memberUids: string[]
}

export type StepDoc = {
  seat: string
  stream: string
  roomCode: string
  actor: string
  x: number
  z: number
  heading: number
  stamp: number
}

export type PlazaQuotaDoc = {
  actor: string
  since: number
  hits: number
}

export type SnapshotProfile = {
  id: string
  name: string
  photo: string
  location: string
  interests?: string
  availability?: string
  meetup?: string
  blocked?: string[]
  saved?: string[]
  notifyMatches?: boolean
  notifyMessages?: boolean
  ratingCount: number
  ratingTotal: number
}

export type SnapshotListing = {
  id: string
  ownerId: string
  name: string
  description: string
  condition: string
  category: string
  wants: string[]
  wantedItemIds?: string[]
  photo: string
  angles: string[]
  mystery: string | null
  terms: Terms
  status: ItemStatus
  swapId?: string | null
  revision: number
  createdAt: number
  updatedAt: number
  haveTags: string[]
  wantTags: string[]
}

export type SnapshotMatch = {
  id: string
  itemIds: string[]
  userIds: string[]
  status: PairStatus
  accepted: string[]
  requestedBy: string | null
  revision: number
  receipts: string[]
  arrived: string[]
  verified: string[]
  disputed: boolean
  meeting: { place: string; time: number } | null
  openedBy?: string[]
  createdAt: number
  updatedAt: number
}

export type SnapshotResult = {
  uid: string
  seen: Record<string, number>
  demoUsername: string | null
  demoReady: boolean
  blockedMembers: { id: string; name: string }[]
  profiles: SnapshotProfile[]
  listings: SnapshotListing[]
  matches: SnapshotMatch[]
  messages: MessageDoc[]
  ratings: { matchId: string; fromId: string; toId: string; stars: number }[]
}

export type RoomSummary = {
  code: string
  title: string
  theme: PlazaTheme
  capacity: number
  listed: boolean
  joined: boolean
  total: number
}

export type RoomPerson = {
  id: string
  name: string
  gift: string
  wants: string[]
  ready: boolean
  online: boolean
  plot: number
  step?: StepDoc
  avatarPath?: string
  arrange: boolean
  trade?: string | null
} & SeatDetails

export type RoomResponse = {
  code: string
  title: string
  listed: boolean
  capacity: number
  theme: PlazaTheme
  revision: number
  plan: number
  host: string
  me: string
  from: Record<string, string>
  time: number
  start: number | null
  expires: number
  history: RoundHistory[]
  stream: string
  alignment: Record<string, ScreenPoint>
  people: RoomPerson[]
}
