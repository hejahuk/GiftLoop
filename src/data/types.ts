export type Profile = {
  id: string
  name: string
  photo: string
  location: string
  interests?: string
  availability?: string
  meetup?: string
  reports?: object[]
  blocked?: string[]
  saved?: string[]
  notifyMatches: boolean
  notifyMessages: boolean
  ratingCount?: number
  ratingTotal?: number
}
export type ListingInput = {
  terms?: import('./terms').Terms
  revision?: number
  angles?: string[]
  mystery?: string | null
  name: string
  photo: string
  category: string
  condition: string
  description: string
  wants: string[]
  wantedItemIds?: string[]
}
export type Listing = ListingInput & {
  id: string
  ownerId: string
  revision?: number
  sealed?: boolean
  demoCopyOf?: string
  status: 'active' | 'reserved' | 'swapped' | 'deleted' | 'paused'
  createdAt: number
  updatedAt: number
  swapId?: string
}
export type MeetOp = 'schedule' | 'arrive' | 'dispute' | 'cancel' | 'code' | 'verify'
export type Match = {
  receipts?: string[]
  arrived?: string[]
  verified?: string[]
  disputed?: boolean
  meeting?: { place: string; time: number }
  id: string
  itemIds: string[]
  userIds: string[]
  status: 'pending' | 'confirmed' | 'completed' | 'declined' | 'cancelled'
  accepted: string[]
  openedBy?: string[]
  revision?: number
  requestedBy?: string | null
  createdAt: number
  updatedAt: number
}
export type Message = {
  id: string
  matchId: string
  senderId: string
  text: string
  photo: string
  createdAt: number
}
export type Rating = { matchId: string; fromId: string; toId: string; stars: number }
export type Snapshot = {
  blockedMembers?: Pick<Profile, 'id' | 'name'>[]
  seen?: Record<string, number>
  guest?: boolean
  demoUsername?: string | null
  demoReady?: boolean
  demoCards?: Record<string, 'starter' | 'next' | 'empty' | 'other'>
  email?: string
  provider?: string
  uid: string
  profiles: Profile[]
  listings: Listing[]
  matches: Match[]
  messages: Message[]
  ratings?: Rating[]
}
export type EmailAction = 'login' | 'register' | 'verify' | 'forgot' | 'reset'
export interface Repository {
  plaza?: import('../plaza/room').Plaza
  personal?(
    op: 'preferences' | 'report' | 'block' | 'unblock',
    args: Record<string, unknown>,
  ): Promise<void>
  emailAccess?(
    step: EmailAction,
    email: string,
    password: string,
    token: string,
  ): Promise<EmailAction | void>
  subscribe(
    next: (data: Snapshot) => void,
    error: (e: Error) => void,
    transition?: () => void,
  ): () => void
  editProfile(changes: Partial<Omit<Profile, 'id' | 'ratingCount' | 'ratingTotal'>>): Promise<void>
  saveInterest(id: string, saving: boolean): Promise<void>
  saveListing(input: ListingInput, id?: string): Promise<string>
  counter(id: string, offerId: string, revision?: number, offerRevision?: number): Promise<string>
  bundle(selection: Listing[], previous?: Match): Promise<string>
  proposeLoop(itemIds: string[], itemRevisions?: number[]): Promise<string>
  request(id: string, targetId: string): Promise<string>
  pause?(id: string, paused: boolean): Promise<void>
  deleteListing(id: string): Promise<void>
  accept(id: string, revision?: number): Promise<void>
  decline(id: string): Promise<void>
  unwrap(id: string): Promise<void>
  meet(match: Match, op: MeetOp, args: Record<string, unknown>): Promise<string>
  complete(id: string, match?: Match): Promise<boolean>
  rate(id: string, stars: number): Promise<void>
  sendMessage(matchId: string, text: string, photo?: string): Promise<void>
  upload(
    file: Blob,
    kind: 'items' | 'mystery' | 'profiles' | 'chats',
    matchId?: string,
  ): Promise<string>
  markRead?(keys: string[]): Promise<void>
  signInDemo?(username: string): Promise<void>
  resetDemo?(mode: 'fresh' | 'ready', presenterCode: string): Promise<void>
  signIn?(signal: AbortSignal): Promise<void>
  signOut?(): Promise<void>
  switchUser?(id: string): Promise<void>
  reset?(): Promise<void>
}
