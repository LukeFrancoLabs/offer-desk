import { orlandoLeads } from './orlando'
import type { HuntState, Lead, Settings, Source, Status } from './types'

export const STORAGE_KEY = 'offer-desk-v2'

const SOURCES: Source[] = ['zillow', 'nextdoor', 'hud', 'fsbo', 'county', 'other']
const STATUSES: Status[] = ['new', 'voicemail', 'callback', 'interested', 'offer', 'contract', 'dead']

export function defaultSettings(): Settings {
  return {
    investorName: '',
    callbackNumber: '',
    city: 'Orlando',
    state: 'FL',
    closeDays: 14,
    rule: 0.7,
    fee: 12000,
    dailyCap: 8,
  }
}

export type Persisted = {
  settings: Settings
  leads: Lead[]
  hunt: HuntState
}

function isLead(value: unknown): value is Lead {
  if (!value || typeof value !== 'object') return false
  const lead = value as Partial<Lead>
  return typeof lead.id === 'string' && typeof lead.address === 'string' && typeof lead.status === 'string'
}

function cleanLead(lead: Lead): Lead {
  return {
    ...lead,
    demo: Boolean(lead.demo),
    addedOn: lead.addedOn || lead.createdAt?.slice(0, 10) || '2026-11-20',
    createdAt: lead.createdAt || new Date().toISOString(),
    source: SOURCES.includes(lead.source) ? lead.source : 'other',
    status: STATUSES.includes(lead.status) ? lead.status : 'new',
    url: lead.url || '',
    city: lead.city || '',
    state: lead.state || '',
    zip: lead.zip || '',
    owner: lead.owner || '',
    phone: lead.phone || '',
    listPrice: Number(lead.listPrice) || 0,
    arv: Number(lead.arv) || 0,
    repairs: Number(lead.repairs) || 0,
    beds: lead.beds ?? null,
    baths: lead.baths ?? null,
    sqft: lead.sqft ?? null,
    daysOnMarket: lead.daysOnMarket ?? null,
    flags: Array.isArray(lead.flags) ? lead.flags.filter((flag) => typeof flag === 'string') : [],
    notes: lead.notes || '',
    log: Array.isArray(lead.log) ? lead.log : [],
  }
}

export function initialState(): Persisted {
  return {
    settings: defaultSettings(),
    leads: orlandoLeads(),
    hunt: {},
  }
}

export function loadState(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return initialState()
    const data = JSON.parse(raw) as Partial<Persisted>
    if (!data || !Array.isArray(data.leads) || !data.settings) return initialState()
    const leads = data.leads.filter(isLead).map(cleanLead)
    const settings = { ...defaultSettings(), ...data.settings }
    if (leads.length > 0 && leads.every((lead) => lead.demo)) {
      return {
        settings: { ...settings, city: 'Orlando', state: 'FL' },
        leads: orlandoLeads(),
        hunt: {},
      }
    }
    return {
      settings,
      leads,
      hunt: data.hunt && typeof data.hunt === 'object' ? data.hunt : {},
    }
  } catch {
    return initialState()
  }
}
