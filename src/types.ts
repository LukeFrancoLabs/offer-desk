export type Source = 'zillow' | 'nextdoor' | 'hud' | 'fsbo' | 'county' | 'other'

export type Status =
  | 'new'
  | 'voicemail'
  | 'callback'
  | 'interested'
  | 'offer'
  | 'contract'
  | 'dead'

export type CallLog = {
  at: string
  status: Status
  note: string
}

export type Lead = {
  id: string
  demo: boolean
  addedOn: string
  createdAt: string
  snoozeUntil?: string
  source: Source
  url: string
  address: string
  city: string
  state: string
  zip: string
  owner: string
  phone: string
  listPrice: number
  arv: number
  repairs: number
  beds: number | null
  baths: number | null
  sqft: number | null
  daysOnMarket: number | null
  flags: string[]
  notes: string
  status: Status
  log: CallLog[]
}

export type Settings = {
  investorName: string
  callbackNumber: string
  city: string
  state: string
  closeDays: number
  rule: number
  fee: number
  dailyCap: number
}

export type HuntState = Record<string, string[]>

export type Tab = 'today' | 'follow' | 'closed'

export type Draft = {
  source: Source
  url: string
  address: string
  city: string
  state: string
  zip: string
  owner: string
  phone: string
  listPrice: number
  arv: number
  repairs: number
  beds: number | null
  baths: number | null
  sqft: number | null
  daysOnMarket: number | null
  flags: string[]
  notes: string
}
