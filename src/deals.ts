import type { Draft, Lead, Settings, Source, Status } from './types'

export const FLAGS = [
  'As-is',
  'Vacant',
  'Foreclosure',
  'Price cut',
  'Long DOM',
  'Estate',
  'Inherited',
  'Divorce',
  'Motivated',
  'Tax',
  'Foundation',
  'Fire',
  'Neighbor tip',
] as const

export const SOURCE_LABEL: Record<Source, string> = {
  zillow: 'Zillow',
  nextdoor: 'Nextdoor',
  hud: 'HUD',
  fsbo: 'FSBO',
  county: 'County',
  other: 'Other',
}

export const STATUS_LABEL: Record<Status, string> = {
  new: 'New',
  voicemail: 'Voicemail',
  callback: 'Callback',
  interested: 'Interested',
  offer: 'Offer sent',
  contract: 'Under contract',
  dead: 'Not a fit',
}

const KEYWORDS: { flag: string; re: RegExp }[] = [
  { flag: 'As-is', re: /as[-\s]?is|investor special|needs tlc|fixer|handyman|cash only|needs work|tear[-\s]?down|gut rehab|sold as is/i },
  { flag: 'Vacant', re: /\bvacant\b|abandoned|unoccupied|empty house/i },
  { flag: 'Foreclosure', re: /foreclos|pre[-\s]?foreclos|\breo\b|bank[-\s]?owned|hud[-\s]?owned|sheriff sale|homestore/i },
  { flag: 'Price cut', re: /price cut|price reduc|just reduced|reduced price|price drop/i },
  { flag: 'Estate', re: /estate sale|\bprobate\b|in the estate/i },
  { flag: 'Inherited', re: /inherit/i },
  { flag: 'Divorce', re: /\bdivorce\b/i },
  { flag: 'Motivated', re: /motivated|must sell|bring all offers|need to sell/i },
  { flag: 'Tax', re: /tax lien|tax delinquent|back taxes|delinquent tax|tax sale/i },
  { flag: 'Foundation', re: /foundation|structural|sagging floor/i },
  { flag: 'Fire', re: /\bfire\b|smoke damage|fire damage|\bmold\b|water damage/i },
  { flag: 'Neighbor tip', re: /nextdoor|does anyone know who owns|neighbor (?:said|post|noticed)/i },
]

const REASONS: Record<string, string> = {
  'As-is': 'Priced as-is. The seller is not promising repairs, so financed buyers are thinner.',
  Vacant: 'Vacant. Taxes, insurance, and grass keep costing them until it sells.',
  Foreclosure: 'Foreclosure, REO, or a sheriff sale. Cash that can close on a date is the product.',
  'Price cut': 'Already reduced. The number on the listing is not the number they started with.',
  'Long DOM': 'It has been sitting. The listing is tired.',
  Estate: 'Estate or probate. Heirs often want a clean cash sale more than a retail remodel.',
  Inherited: 'Inherited. The owner may not want to fund a rehab on a house they do not live in.',
  Divorce: 'Divorce. A closing date can matter more than the last few thousand dollars.',
  Motivated: 'The wording says they need to sell, not just list it.',
  Tax: 'Tax trouble. A cash sale can pay the county at the closing table.',
  Foundation: 'Foundation or structural notes. That is hard to finance.',
  Fire: 'Fire, smoke, mold, or water damage. Retail buyers and their lenders will hesitate.',
  'Neighbor tip': 'This came from a neighbor post. Confirm the owner before you name a price.',
}

export function todayKey(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDays(day: string, count: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const date = new Date(y, (m ?? 1) - 1, d ?? 1)
  date.setDate(date.getDate() + count)
  return todayKey(date)
}

export function money(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value)
}

export function telHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '')
  return digits ? `tel:${digits}` : ''
}

export function score(lead: Pick<Lead, 'flags' | 'daysOnMarket' | 'repairs' | 'listPrice' | 'arv' | 'phone'>): number {
  let value = 22
  const flags = new Set(lead.flags)
  if (flags.has('Foreclosure')) value += 22
  if (flags.has('Tax')) value += 16
  if (flags.has('Fire')) value += 14
  if (flags.has('Foundation')) value += 12
  if (flags.has('As-is')) value += 12
  if (flags.has('Vacant')) value += 10
  if (flags.has('Estate') || flags.has('Inherited')) value += 10
  if (flags.has('Divorce')) value += 8
  if (flags.has('Motivated')) value += 6
  if (flags.has('Price cut')) value += 8
  if (flags.has('Neighbor tip')) value += 6
  if (flags.has('Long DOM')) value += 8
  if ((lead.daysOnMarket ?? 0) >= 120) value += 6
  if (lead.repairs >= 40000) value += 5
  if (lead.listPrice > 0 && lead.arv > lead.listPrice * 1.12) value += 6
  if (!lead.phone) value -= 8
  return Math.max(1, Math.min(99, value))
}

export type Posture = 'need-arv' | 'pass' | 'steep' | 'ready'

export type Deal = {
  buyer: number
  offer: number
  fee: number
  discount: number
  posture: Posture
  line: string
}

function roundDown500(value: number): number {
  if (value <= 0) return 0
  return Math.floor(value / 500) * 500
}

export function priceDeal(lead: Pick<Lead, 'listPrice' | 'arv' | 'repairs' | 'flags'>, settings: Pick<Settings, 'rule' | 'fee'>): Deal {
  const arv = Math.max(0, lead.arv)
  const repairs = Math.max(0, lead.repairs)
  const list = Math.max(0, lead.listPrice)
  const fee = Math.max(0, settings.fee)
  const buyer = Math.max(0, Math.round(arv * settings.rule - repairs))

  if (arv <= 0) {
    return {
      buyer: 0,
      offer: 0,
      fee: 0,
      discount: 0,
      posture: 'need-arv',
      line: 'Add an after-repair value from sold comps before you name a price.',
    }
  }

  const formula = Math.max(0, buyer - fee)
  if (buyer <= 0 || formula <= 0) {
    return {
      buyer,
      offer: 0,
      fee: 0,
      discount: 0,
      posture: 'pass',
      line: 'Repairs eat the spread. Pass, or raise the ARV only if comps support it.',
    }
  }

  const opener = list > 0 ? Math.round(list * 0.88) : formula
  const offer = roundDown500(list > 0 ? Math.min(formula, opener, list) : formula)
  const actualFee = Math.max(0, buyer - offer)
  const discount = list > 0 ? (list - offer) / list : 0
  const steep = list > 0 && discount >= 0.4
  const mild = lead.flags.length < 2 && list > 0 && discount >= 0.25
  const pct = Math.round(discount * 100)
  let line = list > 0
    ? `${pct}% under the list price. Seller gets ${money(offer)} cash. A rehabber can pay ${money(buyer)}, leaving you ${money(actualFee)}.`
    : `No list price yet. Open at ${money(offer)}. A rehabber can pay ${money(buyer)}.`

  if (steep) {
    line = `${pct}% under list is a steep ask. Say the cash close plainly and let them negotiate. ${line}`
  } else if (mild) {
    line += ' The listing shows little distress, so treat this as a lowball.'
  }

  return {
    buyer,
    offer,
    fee: actualFee,
    discount,
    posture: steep ? 'steep' : 'ready',
    line,
  }
}

export function reasons(lead: Pick<Lead, 'flags' | 'daysOnMarket' | 'listPrice' | 'arv'>): string[] {
  const lines = lead.flags
    .map((flag) => REASONS[flag])
    .filter((line): line is string => Boolean(line))
  if ((lead.daysOnMarket ?? 0) >= 60) {
    lines.push(`${lead.daysOnMarket} days on market.`)
  }
  if (lead.arv > 0 && lead.listPrice > 0 && lead.arv > lead.listPrice) {
    lines.push(`List is ${money(lead.listPrice)} against a ${money(lead.arv)} repaired resale.`)
  }
  if (!lines.length) {
    lines.push('Nothing here screams distress yet. Read the remarks again before you call.')
  }
  return lines.slice(0, 4)
}

export function callScript(lead: Pick<Lead, 'owner' | 'address' | 'city'>, settings: Pick<Settings, 'investorName' | 'callbackNumber' | 'closeDays'>, offer: number): string {
  const owner = lead.owner.trim().split(/\s+/)[0]
  const hello = owner ? `Hi, is this ${owner}?` : `Hi, I'm calling about ${lead.address}.`
  const name = settings.investorName.trim()
  const who = name ? `My name is ${name}. I'm a local investor, not an agent.` : `I'm a local investor, not an agent.`
  const price = offer > 0
    ? `I can offer ${money(offer)} cash.`
    : `I'd like to make a cash offer once I've confirmed the condition.`
  const callback = settings.callbackNumber.trim()
    ? ` They can reach me at ${settings.callbackNumber.trim()}.`
    : ''
  return `${hello} ${who} I buy houses as-is in ${lead.city || 'the area'} — you don't clean it out, you don't make repairs, and we can close in about ${settings.closeDays} days. ${price} Would you be open to that?`
    + callback
}

export function voicemailScript(lead: Pick<Lead, 'address'>, settings: Pick<Settings, 'investorName' | 'callbackNumber' | 'closeDays'>, offer: number): string {
  const name = settings.investorName.trim() || 'a local investor'
  const price = offer > 0 ? ` My cash offer is ${money(offer)}.` : ''
  const callback = settings.callbackNumber.trim() ? ` Call me back at ${settings.callbackNumber.trim()}.` : ' Call me back when you can.'
  return `Hi, this is ${name} calling about ${lead.address}. I buy houses as-is for cash and can close in about ${settings.closeDays} days.${price}${callback}`
}

export function repairGuess(lead: Pick<Lead, 'flags' | 'sqft'>): number {
  if (lead.flags.includes('Fire')) return 65000
  if (lead.flags.includes('Foundation')) return 45000
  if (lead.flags.includes('Foreclosure') || lead.flags.includes('As-is')) return 32000
  if (lead.sqft) return Math.round(lead.sqft * 25)
  return 20000
}

export function rank(lead: Lead, day: string): number {
  const fresh = lead.addedOn === day ? 1000 : 0
  const dialable = lead.phone ? 1 : 0
  return fresh + score(lead) * 10 + dialable
}

export function isSnoozed(lead: Lead, day: string): boolean {
  return Boolean(lead.snoozeUntil && lead.snoozeUntil > day)
}

export function todayLeads(leads: Lead[], day: string): Lead[] {
  return leads
    .filter((lead) => (lead.status === 'new' || lead.status === 'voicemail') && !isSnoozed(lead, day))
    .sort((a, b) => rank(b, day) - rank(a, day))
}

export function followLeads(leads: Lead[]): Lead[] {
  const order: Status[] = ['callback', 'interested', 'offer']
  return leads
    .filter((lead) => order.includes(lead.status))
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || score(b) - score(a))
}

export function closedLeads(leads: Lead[]): Lead[] {
  return leads
    .filter((lead) => lead.status === 'contract' || lead.status === 'dead')
    .sort((a, b) => (a.status === b.status ? 0 : a.status === 'contract' ? -1 : 1))
}

export function snoozedCount(leads: Lead[], day: string): number {
  return leads.filter((lead) => (lead.status === 'new' || lead.status === 'voicemail') && isSnoozed(lead, day)).length
}

export type HuntLink = {
  id: string
  source: string
  label: string
  href: string
}

export function huntLinks(city: string, state: string): HuntLink[] {
  const place = `${city} ${state}`.trim()
  const slug = `${city}-${state}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
  const q = (value: string) => encodeURIComponent(value)
  const zillowBase = slug ? `https://www.zillow.com/${slug}` : 'https://www.zillow.com'
  const links: HuntLink[] = [
    {
      id: 'zillow-reo',
      source: 'Zillow',
      label: 'Foreclosures',
      href: `${zillowBase}/foreclosures/`,
    },
    {
      id: 'zillow-fsbo',
      source: 'Zillow',
      label: 'For sale by owner',
      href: `${zillowBase}/fsbo/`,
    },
    {
      id: 'zillow-cut',
      source: 'Zillow',
      label: 'As-is and price cuts',
      href: `https://www.google.com/search?q=${q(`site:zillow.com ${place} "as-is" OR "needs TLC" OR "price cut" OR "investor special" OR vacant`)}`,
    },
    {
      id: 'nextdoor',
      source: 'Nextdoor',
      label: 'Neighbor posts',
      href: `https://www.google.com/search?q=${q(`site:nextdoor.com ${place} (vacant OR foreclosure OR inherited OR "for sale" OR "as-is")`)}`,
    },
    {
      id: 'hud',
      source: 'HUD',
      label: 'HUD HomeStore',
      href: `https://www.google.com/search?q=${q(`site:hudhomestore.gov ${place}`)}`,
    },
    {
      id: 'county',
      source: 'County',
      label: 'Tax and sheriff sales',
      href: `https://www.google.com/search?q=${q(`${place} sheriff sale OR "tax delinquent" property list`)}`,
    },
  ]
  if (city.trim().toLowerCase() === 'orlando' && state.trim().toUpperCase() === 'FL') {
    links.unshift(
      {
        id: 'oc-foreclosure',
        source: 'County',
        label: 'Foreclosure auction',
        href: 'https://www.myorangeclerk.realforeclose.com/index.cfm?zaction=AUCTION&Zmethod=PREVIEW',
      },
      {
        id: 'oc-taxdeed',
        source: 'County',
        label: 'Tax deed auction',
        href: 'https://orange.realtaxdeed.com/index.cfm?zaction=AUCTION&Zmethod=PREVIEW',
      },
    )
  }
  return links
}

function blankDraft(city: string, state: string): Draft {
  return {
    source: 'other',
    url: '',
    address: '',
    city,
    state,
    zip: '',
    owner: '',
    phone: '',
    listPrice: 0,
    arv: 0,
    repairs: 0,
    beds: null,
    baths: null,
    sqft: null,
    daysOnMarket: null,
    flags: [],
    notes: '',
  }
}

function dollarAmounts(text: string): number[] {
  const amounts: number[] = []
  const re = /\$\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{4,})/g
  for (const match of text.matchAll(re)) {
    const index = match.index ?? 0
    const before = text.slice(Math.max(0, index - 28), index).toLowerCase()
    if (/cut|reduc|drop|hoa|\/mo|per month|month/.test(before)) continue
    const value = Number(match[1].replace(/,/g, ''))
    if (value >= 20000) amounts.push(value)
  }
  return amounts
}

function detectSource(text: string): Source {
  if (/nextdoor\.com|\bnextdoor\b/i.test(text)) return 'nextdoor'
  if (/hudhomestore|hud home|case number/i.test(text)) return 'hud'
  if (/zillow\.com|\bzillow\b/i.test(text)) return 'zillow'
  if (/for sale by owner|\bfsbo\b/i.test(text)) return 'fsbo'
  if (/sheriff sale|tax delinquent|delinquent tax|auditor/i.test(text)) return 'county'
  return 'other'
}

export function parseListing(text: string, market: { city: string; state: string }): Draft {
  const draft = blankDraft(market.city, market.state)
  const cleaned = text.replace(/\u00a0/g, ' ').trim()
  if (!cleaned) return draft

  const full = cleaned.match(
    /(\d{1,6}\s+[A-Za-z0-9.'#/-]+(?:\s+[A-Za-z0-9.'#/-]+){0,6}),\s*([A-Za-z .'-]+?),\s*([A-Z]{2})\s*(\d{5})(?:-\d{4})?/,
  )
  if (full) {
    draft.address = full[1].replace(/\s+/g, ' ').trim()
    draft.city = full[2].trim()
    draft.state = full[3]
    draft.zip = full[4]
  } else {
    const street = cleaned.match(/\b(\d{1,6}\s+[A-Za-z0-9.'#/-]+(?:\s+[A-Za-z0-9.'#/-]+){0,5})/)
    const named = cleaned.match(/\b(?:on|at)\s+([A-Z][A-Za-z0-9.'/-]+(?:\s+[A-Z][A-Za-z0-9.'/-]+){0,3})/)
    draft.address = (street?.[1] || named?.[1] || cleaned.split('\n')[0] || 'Untitled listing').replace(/\s+/g, ' ').trim().slice(0, 90)
  }

  const amounts = dollarAmounts(cleaned)
  if (amounts.length) draft.listPrice = Math.min(...amounts)
  draft.arv = draft.listPrice

  const beds = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:bd|beds?|br|bedrooms?)\b/i)
  const baths = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:ba|baths?|bathrooms?)\b/i)
  const sqft = cleaned.match(/(\d{1,3}(?:,\d{3})+|\d{3,6})\s*(?:sq\.?\s*ft|sqft|square feet)\b/i)
  const dom = cleaned.match(/(\d+)\s+days?\s+on\s+/i)
  if (beds) draft.beds = Number(beds[1])
  if (baths) draft.baths = Number(baths[1])
  if (sqft) draft.sqft = Number(sqft[1].replace(/,/g, ''))
  if (dom) draft.daysOnMarket = Number(dom[1])

  const phone = cleaned.match(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/)
  if (phone) draft.phone = phone[0]
  const owner = cleaned.match(/(?:owner|seller|contact)\s*[:\-]\s*([A-Za-z][A-Za-z.'-]+(?:\s+[A-Za-z][A-Za-z.'-]+){0,2})/i)
  if (owner) draft.owner = owner[1]
  const url = cleaned.match(/https?:\/\/[^\s)]+/i)
  if (url) draft.url = url[0].replace(/[.,]$/, '')

  const flags = new Set<string>()
  for (const keyword of KEYWORDS) {
    if (keyword.re.test(cleaned)) flags.add(keyword.flag)
  }
  if ((draft.daysOnMarket ?? 0) >= 60) flags.add('Long DOM')
  if (amounts.length >= 2 && Math.max(...amounts) > Math.min(...amounts) * 1.03) flags.add('Price cut')
  draft.flags = FLAGS.filter((flag) => flags.has(flag))
  draft.source = detectSource(cleaned)
  draft.notes = cleaned.slice(0, 700)
  return draft
}

export function createLead(draft: Draft, day: string): Lead {
  return {
    ...draft,
    id: crypto.randomUUID(),
    demo: false,
    addedOn: day,
    createdAt: new Date().toISOString(),
    status: 'new',
    log: [],
    flags: [...draft.flags],
  }
}

function csvSplit(line: string): string[] {
  const cells: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]
    if (quoted && char === '"' && line[i + 1] === '"') {
      current += '"'
      i += 1
    } else if (char === '"') {
      quoted = !quoted
    } else if (char === ',' && !quoted) {
      cells.push(current.trim())
      current = ''
    } else {
      current += char
    }
  }
  cells.push(current.trim())
  return cells
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

export function leadsToCsv(leads: Lead[]): string {
  const headers = ['address', 'city', 'state', 'zip', 'owner', 'phone', 'listPrice', 'arv', 'repairs', 'beds', 'baths', 'sqft', 'daysOnMarket', 'source', 'status', 'flags', 'notes', 'url']
  const lines = [headers.join(',')]
  for (const lead of leads) {
    const row = [
      lead.address,
      lead.city,
      lead.state,
      lead.zip,
      lead.owner,
      lead.phone,
      String(lead.listPrice),
      String(lead.arv),
      String(lead.repairs),
      lead.beds ?? '',
      lead.baths ?? '',
      lead.sqft ?? '',
      lead.daysOnMarket ?? '',
      lead.source,
      lead.status,
      lead.flags.join('|'),
      lead.notes,
      lead.url,
    ].map((value) => csvCell(String(value)))
    lines.push(row.join(','))
  }
  return lines.join('\n')
}

export function csvToDrafts(text: string, market: { city: string; state: string }): Draft[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim())
  if (lines.length < 2) return []
  const headers = csvSplit(lines[0]).map((header) => header.toLowerCase())
  const index = (name: string) => headers.indexOf(name)
  if (index('address') === -1) return []
  const drafts: Draft[] = []
  for (const line of lines.slice(1)) {
    const cells = csvSplit(line)
    const read = (name: string) => cells[index(name)] ?? ''
    const numeric = (name: string) => {
      const value = Number(read(name).replace(/[$,]/g, ''))
      return Number.isFinite(value) ? value : 0
    }
    const optional = (name: string) => {
      const raw = read(name)
      if (!raw) return null
      const value = Number(raw)
      return Number.isFinite(value) ? value : null
    }
    const address = read('address')
    if (!address) continue
    const source = read('source') as Source
    const flags = read('flags').split(/[|;]/).map((flag) => flag.trim()).filter((flag) => (FLAGS as readonly string[]).includes(flag))
    drafts.push({
      source: source in SOURCE_LABEL ? source : 'other',
      url: read('url'),
      address,
      city: read('city') || market.city,
      state: (read('state') || market.state).slice(0, 2).toUpperCase(),
      zip: read('zip'),
      owner: read('owner'),
      phone: read('phone'),
      listPrice: numeric('listprice'),
      arv: numeric('arv') || numeric('listprice'),
      repairs: numeric('repairs'),
      beds: optional('beds'),
      baths: optional('baths'),
      sqft: optional('sqft'),
      daysOnMarket: optional('daysonmarket'),
      flags,
      notes: read('notes'),
    })
  }
  return drafts
}

export function averageDiscount(leads: Lead[], settings: Settings): number | null {
  const discounts = leads
    .map((lead) => priceDeal(lead, settings))
    .filter((deal) => deal.offer > 0 && deal.discount > 0)
    .map((deal) => deal.discount)
  if (!discounts.length) return null
  return discounts.reduce((sum, value) => sum + value, 0) / discounts.length
}
