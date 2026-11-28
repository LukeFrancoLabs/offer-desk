import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FLAGS,
  SOURCE_LABEL,
  STATUS_LABEL,
  addDays,
  averageDiscount,
  callScript,
  closedLeads,
  createLead,
  csvToDrafts,
  followLeads,
  huntLinks,
  isSnoozed,
  leadsToCsv,
  money,
  parseListing,
  priceDeal,
  reasons,
  repairGuess,
  score,
  snoozedCount,
  telHref,
  todayKey,
  todayLeads,
  voicemailScript,
} from './deals'
import { orlandoLeads } from './orlando'
import { sampleLeads } from './sample'
import { STORAGE_KEY, loadState } from './storage'
import type { Draft, Lead, Settings, Source, Status, Tab } from './types'

const FILTERS: { id: 'all' | Source; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'zillow', label: 'Zillow' },
  { id: 'nextdoor', label: 'Nextdoor' },
  { id: 'hud', label: 'HUD' },
  { id: 'fsbo', label: 'FSBO' },
  { id: 'county', label: 'County' },
  { id: 'other', label: 'Other' },
]

const OUTCOMES: { status: Status; label: string; tone?: 'good' | 'bad' }[] = [
  { status: 'voicemail', label: 'Voicemail' },
  { status: 'callback', label: 'Callback' },
  { status: 'interested', label: 'Interested', tone: 'good' },
  { status: 'offer', label: 'Offer sent', tone: 'good' },
  { status: 'contract', label: 'Contract', tone: 'good' },
  { status: 'dead', label: 'Not a fit', tone: 'bad' },
]

function blankDraft(settings: Settings): Draft {
  return {
    source: 'other',
    url: '',
    address: '',
    city: settings.city,
    state: settings.state,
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

function matchesFilter(lead: Lead, filter: 'all' | Source): boolean {
  return filter === 'all' || lead.source === filter
}

function download(filename: string, contents: string) {
  const blob = new Blob([contents], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  wide,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  wide?: boolean
}) {
  return (
    <label className={wide ? 'field wide' : 'field'}>
      <span>{label}</span>
      <input value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function MoneyField({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (value: number) => void
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        inputMode="decimal"
        value={value ? String(value) : ''}
        placeholder="0"
        onChange={(event) => {
          const next = Number(event.target.value.replace(/[$,\s]/g, ''))
          onChange(Number.isFinite(next) ? next : 0)
        }}
      />
    </label>
  )
}

export function App() {
  const loaded = useRef(loadState())
  const [settings, setSettings] = useState(loaded.current.settings)
  const [leads, setLeads] = useState(loaded.current.leads)
  const [hunt, setHunt] = useState(loaded.current.hunt)
  const [tab, setTab] = useState<Tab>('today')
  const [filter, setFilter] = useState<'all' | Source>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mode, setMode] = useState<'sheet' | 'add'>('sheet')
  const [raw, setRaw] = useState('')
  const [draft, setDraft] = useState<Draft>(() => blankDraft(loaded.current.settings))
  const [callNote, setCallNote] = useState('')
  const [copied, setCopied] = useState<'live' | 'vm' | ''>('')
  const [importError, setImportError] = useState('')
  const rulesRef = useRef<HTMLDialogElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const replacedSamples = useRef(false)
  const day = todayKey()

  useEffect(() => {
    if (replacedSamples.current) return
    replacedSamples.current = true
    if (leads.length > 0 && leads.every((lead) => lead.demo)) {
      setSettings((current) => ({ ...current, city: 'Orlando', state: 'FL' }))
      setLeads(orlandoLeads())
      setSelectedId(null)
    }
  }, [leads])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, leads, hunt }))
    } catch {
      /* The book stays in memory if the browser refuses more storage. */
    }
  }, [settings, leads, hunt])

  const today = useMemo(
    () => todayLeads(leads, day).filter((lead) => matchesFilter(lead, filter)),
    [leads, day, filter],
  )
  const follow = useMemo(
    () => followLeads(leads).filter((lead) => matchesFilter(lead, filter)),
    [leads, filter],
  )
  const closed = useMemo(
    () => closedLeads(leads).filter((lead) => matchesFilter(lead, filter)),
    [leads, filter],
  )
  const callList = today.slice(0, settings.dailyCap)
  const later = today.slice(settings.dailyCap)
  const visible = tab === 'today' ? [...callList, ...later] : tab === 'follow' ? follow : closed
  const selected = leads.find((lead) => lead.id === selectedId) ?? null
  const deal = selected ? priceDeal(selected, settings) : null
  const links = huntLinks(settings.city, settings.state)
  const checked = hunt[day] ?? []
  const paused = snoozedCount(leads, day)
  const realLeads = leads.filter((lead) => !lead.demo).length
  const offerSum = callList.reduce((sum, lead) => sum + priceDeal(lead, settings).offer, 0)
  const avg = averageDiscount(callList, settings)

  useEffect(() => {
    if (mode !== 'sheet') return
    if (selectedId && visible.some((lead) => lead.id === selectedId)) return
    setSelectedId(visible[0]?.id ?? null)
  }, [mode, selectedId, visible])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return
      if (event.key !== 'j' && event.key !== 'k') return
      const ids = visible.map((lead) => lead.id)
      const index = selectedId ? ids.indexOf(selectedId) : -1
      const next = event.key === 'j' ? Math.min(ids.length - 1, index + 1) : Math.max(0, index - 1)
      if (ids[next]) {
        setMode('sheet')
        setSelectedId(ids[next])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [visible, selectedId])

  function patchSettings(partial: Partial<Settings>) {
    setSettings((current) => ({ ...current, ...partial }))
  }

  function patchLead(id: string, partial: Partial<Lead>) {
    setLeads((current) => current.map((lead) => (lead.id === id ? { ...lead, ...partial } : lead)))
  }

  function logOutcome(status: Status) {
    if (!selected) return
    const note = callNote.trim()
    patchLead(selected.id, {
      status,
      snoozeUntil: undefined,
      log: [{ at: new Date().toISOString(), status, note }, ...selected.log],
    })
    setCallNote('')
  }

  function copyText(kind: 'live' | 'vm', text: string) {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(kind)
      window.setTimeout(() => setCopied(''), 1600)
    })
  }

  function readListing(text: string) {
    const parsed = parseListing(text, settings)
    setDraft((current) => ({
      ...current,
      ...parsed,
      city: parsed.city || current.city || settings.city,
      state: parsed.state || current.state || settings.state,
    }))
  }

  function addDraft() {
    if (!draft.address.trim()) return
    const lead = createLead({ ...draft, address: draft.address.trim() }, day)
    setLeads((current) => [lead, ...current])
    setSelectedId(lead.id)
    setMode('sheet')
    setTab('today')
    setRaw('')
    setDraft(blankDraft(settings))
  }

  function toggleFlag(flag: string) {
    setDraft((current) => ({
      ...current,
      flags: current.flags.includes(flag)
        ? current.flags.filter((item) => item !== flag)
        : FLAGS.filter((item) => item === flag || current.flags.includes(item)),
    }))
  }

  function toggleHunt(id: string) {
    setHunt((current) => {
      const existing = current[day] ?? []
      const next = existing.includes(id) ? existing.filter((item) => item !== id) : [...existing, id]
      return { ...current, [day]: next }
    })
  }

  function restoreSamples() {
    setLeads((current) => {
      const ids = new Set(current.map((lead) => lead.id))
      return [...sampleLeads().filter((lead) => !ids.has(lead.id)), ...current]
    })
  }

  const dateLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <p className="mark">Offer Desk</p>
          <p className="tag">Distressed houses. All-cash offers. A list you can dial.</p>
        </div>
        <div className="when">
          <p className="when-date">{dateLabel}</p>
          <p className="when-count">
            <strong>{callList.length}</strong>
            to call in {settings.city || 'your market'}, {settings.state}
          </p>
        </div>
        <div className="market">
          <label>
            City
            <input value={settings.city} onChange={(event) => patchSettings({ city: event.target.value })} />
          </label>
          <label>
            State
            <input
              value={settings.state}
              maxLength={2}
              onChange={(event) => patchSettings({ state: event.target.value.toUpperCase() })}
            />
          </label>
          <button type="button" className="ghost" onClick={() => rulesRef.current?.showModal()}>
            Offer rules
          </button>
          <button
            type="button"
            className="solid"
            onClick={() => {
              setDraft(blankDraft(settings))
              setRaw('')
              setMode('add')
            }}
          >
            Add listing
          </button>
        </div>
      </header>

      <section className="stats" aria-label="Today">
        <div>
          <span>To call</span>
          <strong>{callList.length}</strong>
        </div>
        <div>
          <span>Follow-ups</span>
          <strong>{follow.length}</strong>
        </div>
        <div>
          <span>Avg discount</span>
          <strong>{avg == null ? '—' : `${Math.round(avg * 100)}%`}</strong>
        </div>
        <div>
          <span>Cash on today's list</span>
          <strong>{offerSum ? money(offerSum) : '—'}</strong>
        </div>
      </section>

      <div className="workspace">
        <aside className="rail">
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'today'} onClick={() => { setTab('today'); setMode('sheet') }}>
              Today <em>{today.length}</em>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'follow'} onClick={() => { setTab('follow'); setMode('sheet') }}>
              Follow-up <em>{follow.length}</em>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'closed'} onClick={() => { setTab('closed'); setMode('sheet') }}>
              Closed <em>{closed.length}</em>
            </button>
          </div>
          <div className="filters">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={filter === item.id ? 'chip on' : 'chip'}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="queue">
            {tab === 'today' && paused > 0 && (
              <p className="group-label">{paused} snoozed for tomorrow</p>
            )}
            {visible.length === 0 && (
              <p className="empty">
                {tab === 'today'
                  ? 'Nobody to call in this filter. Add a listing, or clear the source filter.'
                  : tab === 'follow'
                    ? 'No callbacks yet. Log a call as interested and it will wait here.'
                    : 'Nothing closed. Passed and contracted leads land here.'}
              </p>
            )}
            {tab === 'today' && callList.length > 0 && <p className="group-label">Call these</p>}
            {(tab === 'today' ? callList : visible).map((lead) => (
              <QueueRow
                key={lead.id}
                lead={lead}
                settings={settings}
                selected={mode === 'sheet' && lead.id === selectedId}
                onSelect={() => {
                  setMode('sheet')
                  setSelectedId(lead.id)
                }}
              />
            ))}
            {tab === 'today' && later.length > 0 && (
              <>
                <p className="group-label">Also in the book</p>
                {later.map((lead) => (
                  <QueueRow
                    key={lead.id}
                    lead={lead}
                    settings={settings}
                    selected={mode === 'sheet' && lead.id === selectedId}
                    onSelect={() => {
                      setMode('sheet')
                      setSelectedId(lead.id)
                    }}
                  />
                ))}
              </>
            )}
          </div>
          <details className={realLeads === 0 && checked.length < links.length ? 'hunt attention' : 'hunt'}>
            <summary>
              <span>Check today's sources</span>
              <span>{checked.length}/{links.length}</span>
            </summary>
            <p>
              Opens a search for {settings.city || 'your city'}, {settings.state}. Copy a distressed listing back into Offer Desk. The call list stays in this browser and is here tomorrow.
            </p>
            <ul>
              {links.map((link) => (
                <li key={link.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={checked.includes(link.id)}
                      onChange={() => toggleHunt(link.id)}
                    />
                    <span>{link.source}</span>
                    <em>{link.label}</em>
                  </label>
                  <a href={link.href} target="_blank" rel="noreferrer">Open</a>
                </li>
              ))}
            </ul>
          </details>
        </aside>

        <main className="sheet">
          {mode === 'add' ? (
            <Composer
              raw={raw}
              draft={draft}
              settings={settings}
              onRaw={setRaw}
              onDraft={setDraft}
              onRead={() => readListing(raw)}
              onPaste={(text) => {
                setRaw(text)
                readListing(text)
              }}
              onToggleFlag={toggleFlag}
              onCancel={() => setMode('sheet')}
              onAdd={addDraft}
            />
          ) : selected && deal ? (
            <DealSheet
              lead={selected}
              settings={settings}
              deal={deal}
              copied={copied}
              callNote={callNote}
              onCallNote={setCallNote}
              onPatch={(partial) => patchLead(selected.id, partial)}
              onOutcome={logOutcome}
              onSnooze={() => patchLead(selected.id, { snoozeUntil: addDays(day, 1) })}
              onCopy={copyText}
              onDelete={() => {
                setLeads((current) => current.filter((lead) => lead.id !== selected.id))
              }}
              onRestore={() => patchLead(selected.id, { status: 'new', snoozeUntil: undefined })}
            />
          ) : (
            <div className="blank">
              <p className="mark">No lead selected</p>
              <p>Add a Zillow, Nextdoor, HUD, or county listing and it joins today's calls.</p>
              <button type="button" className="solid" onClick={() => setMode('add')}>Add listing</button>
            </div>
          )}
        </main>
      </div>

      <dialog
        ref={rulesRef}
        className="rules"
        onClick={(event) => {
          if (event.target === rulesRef.current) rulesRef.current?.close()
        }}
      >
        <form
          method="dialog"
          onSubmit={(event) => {
            event.preventDefault()
            rulesRef.current?.close()
          }}
        >
          <header>
            <h2>Offer rules</h2>
            <p>The cash offer is ARV times this percentage, minus repairs, minus your fee, and capped about 12% under the list price.</p>
          </header>
          <div className="rules-grid">
            <label className="field wide">
              <span>Your name on the call</span>
              <input
                value={settings.investorName}
                placeholder="Alex Morgan"
                onChange={(event) => patchSettings({ investorName: event.target.value })}
              />
            </label>
            <label className="field wide">
              <span>Callback number</span>
              <input
                value={settings.callbackNumber}
                placeholder="(614) 555-0100"
                onChange={(event) => patchSettings({ callbackNumber: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Days to close</span>
              <input
                inputMode="numeric"
                value={String(settings.closeDays)}
                onChange={(event) => patchSettings({ closeDays: Math.max(1, Math.min(90, Number(event.target.value) || 1)) })}
              />
            </label>
            <label className="field">
              <span>Calls per day</span>
              <input
                inputMode="numeric"
                value={String(settings.dailyCap)}
                onChange={(event) => patchSettings({ dailyCap: Math.max(1, Math.min(30, Number(event.target.value) || 1)) })}
              />
            </label>
            <label className="field wide">
              <span>Assignment fee you keep</span>
              <input
                inputMode="decimal"
                value={String(settings.fee)}
                onChange={(event) => patchSettings({ fee: Math.max(0, Number(event.target.value.replace(/[$,\s]/g, '')) || 0) })}
              />
            </label>
            <div className="field wide">
              <span>Rehabber ceiling</span>
              <div className="seg">
                {[0.65, 0.7, 0.75].map((rule) => (
                  <button
                    key={rule}
                    type="button"
                    className={settings.rule === rule ? 'on' : ''}
                    onClick={() => patchSettings({ rule })}
                  >
                    {Math.round(rule * 100)}%
                  </button>
                ))}
              </div>
            </div>
          </div>
          {importError && <p className="form-error">{importError}</p>}
          <footer>
            <button type="button" className="ghost" onClick={() => download(`offer-desk-${day}.csv`, leadsToCsv(leads))}>
              Export CSV
            </button>
            <button type="button" className="ghost" onClick={() => fileRef.current?.click()}>
              Import CSV
            </button>
            {leads.some((lead) => lead.demo) ? (
              <button type="button" className="ghost" onClick={() => setLeads((current) => current.filter((lead) => !lead.demo))}>
                Remove sample leads
              </button>
            ) : (
              <button type="button" className="ghost" onClick={restoreSamples}>
                Restore sample book
              </button>
            )}
            <button type="submit" className="solid">Done</button>
          </footer>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file) return
              const reader = new FileReader()
              reader.onload = () => {
                const drafts = csvToDrafts(String(reader.result ?? ''), settings)
                if (!drafts.length) {
                  setImportError('No rows imported. The first line needs an address column.')
                  return
                }
                setImportError('')
                setLeads((current) => [...drafts.map((item) => createLead(item, day)), ...current])
                setTab('today')
                rulesRef.current?.close()
              }
              reader.readAsText(file)
            }}
          />
        </form>
      </dialog>
    </div>
  )
}

function QueueRow({
  lead,
  settings,
  selected,
  onSelect,
}: {
  lead: Lead
  settings: Settings
  selected: boolean
  onSelect: () => void
}) {
  const deal = priceDeal(lead, settings)
  const flags = lead.flags.slice(0, 2).join(' · ')
  return (
    <button type="button" className={selected ? 'row selected' : 'row'} onClick={onSelect}>
      <span className={score(lead) >= 75 ? 'score hot' : 'score'}>{score(lead)}</span>
      <span className="row-main">
        <span className="row-top">
          <span className="addr">{lead.address}</span>
          {lead.demo && <span className="pill">Sample</span>}
        </span>
        <span className="meta">
          {SOURCE_LABEL[lead.source]}
          {flags ? ` · ${flags}` : ''}
          {lead.status !== 'new' ? ` · ${STATUS_LABEL[lead.status]}` : ''}
        </span>
        <span className="ask">
          {deal.offer > 0 ? `${money(deal.offer)} cash` : 'Price the offer'}
          {deal.discount > 0 ? ` · ${Math.round(deal.discount * 100)}% under list` : ''}
          {lead.phone ? '' : ' · no number'}
        </span>
      </span>
    </button>
  )
}

function DealSheet({
  lead,
  settings,
  deal,
  copied,
  callNote,
  onCallNote,
  onPatch,
  onOutcome,
  onSnooze,
  onCopy,
  onDelete,
  onRestore,
}: {
  lead: Lead
  settings: Settings
  deal: ReturnType<typeof priceDeal>
  copied: 'live' | 'vm' | ''
  callNote: string
  onCallNote: (value: string) => void
  onPatch: (partial: Partial<Lead>) => void
  onOutcome: (status: Status) => void
  onSnooze: () => void
  onCopy: (kind: 'live' | 'vm', text: string) => void
  onDelete: () => void
  onRestore: () => void
}) {
  const live = callScript(lead, settings, deal.offer)
  const vm = voicemailScript(lead, settings, deal.offer)
  const why = reasons(lead)
  const closed = lead.status === 'contract' || lead.status === 'dead'
  const comp = lead.sqft && lead.arv ? Math.round(lead.arv / lead.sqft) : null

  return (
    <article>
      {lead.demo && (
        <p className="banner">Sample lead. The person, phone, and address are fictional, so you can learn the desk before you paste a real listing.</p>
      )}
      {!lead.demo && lead.source === 'county' && !lead.phone && (
        <p className="banner">Public auction record. No owner phone is published, so the call button stays off until you add a number you have a lawful reason to dial.</p>
      )}
      {lead.arv > 0 && lead.arv === lead.listPrice && lead.listPrice > 0 && (
        <p className="banner warn">ARV is still the list price. Replace it with a repaired comp before you trust the offer.</p>
      )}
      {lead.repairs === 0 && lead.flags.some((flag) => flag === 'Fire' || flag === 'Foundation' || flag === 'As-is' || flag === 'Foreclosure') && (
        <p className="banner warn">Repairs are $0. Add a rehab budget, or use the repair guess, before you name this price on a call.</p>
      )}
      <p className="kicker">
        {SOURCE_LABEL[lead.source]}
        {lead.city ? ` · ${lead.city}, ${lead.state} ${lead.zip}` : ''}
        {isSnoozed(lead, todayKey()) ? ` · back on ${lead.snoozeUntil}` : ''}
      </p>
      <input
        className="address"
        value={lead.address}
        aria-label="Address"
        onChange={(event) => onPatch({ address: event.target.value })}
      />
      <div className="place-row">
        <input value={lead.owner} aria-label="Owner" placeholder="Owner name" onChange={(event) => onPatch({ owner: event.target.value })} />
        <input value={lead.city} aria-label="City" placeholder="City" onChange={(event) => onPatch({ city: event.target.value })} />
        <input value={lead.state} aria-label="State" placeholder="ST" maxLength={2} onChange={(event) => onPatch({ state: event.target.value.toUpperCase() })} />
        <input value={lead.zip} aria-label="ZIP" placeholder="ZIP" onChange={(event) => onPatch({ zip: event.target.value })} />
      </div>
      <div className="flags">
        {lead.flags.map((flag) => <span key={flag}>{flag}</span>)}
        {lead.daysOnMarket != null && <span>{lead.daysOnMarket} days</span>}
        {lead.beds != null && <span>{lead.beds} bd</span>}
        {lead.baths != null && <span>{lead.baths} ba</span>}
        {lead.sqft != null && <span>{lead.sqft.toLocaleString()} sqft</span>}
      </div>

      <section className={`offer ${deal.posture}`}>
        <p>Cash offer</p>
        <strong>{deal.offer > 0 ? money(deal.offer) : '—'}</strong>
      </section>

      <section className="dial">
        <label>
          <span>Phone</span>
          <input value={lead.phone} placeholder="Add a number" onChange={(event) => onPatch({ phone: event.target.value })} />
        </label>
        {telHref(lead.phone) ? (
          <a className="call" href={telHref(lead.phone)}>Call {lead.owner.trim().split(/\s+/)[0] || 'owner'}</a>
        ) : (
          <span className="call off">Add a number to call</span>
        )}
        {!closed && <button type="button" className="ghost" onClick={onSnooze}>Try tomorrow</button>}
      </section>
      {!closed && (
        <label className="note tight">
          <span>What they said</span>
          <textarea value={callNote} rows={2} placeholder="Optional note for this call" onChange={(event) => onCallNote(event.target.value)} />
        </label>
      )}

      {!closed && (
        <div className="outcomes">
          {OUTCOMES.map((outcome) => (
            <button
              key={outcome.status}
              type="button"
              className={outcome.tone ? `tone ${outcome.tone} ${lead.status === outcome.status ? 'on' : ''}` : lead.status === outcome.status ? 'on' : ''}
              onClick={() => onOutcome(outcome.status)}
            >
              {outcome.label}
            </button>
          ))}
        </div>
      )}
      {closed && <button type="button" className="solid restore" onClick={onRestore}>Put back on today's list</button>}

      <p className="offer-line">{deal.line}</p>
      {deal.offer > 0 && (
        <p className="split">
          Rehabber ceiling {money(deal.buyer)} · you keep {money(deal.fee)}
          {comp ? ` · ${money(comp)} / sqft ARV` : ''}
        </p>
      )}

      <div className="fields">
        <MoneyField label="List price" value={lead.listPrice} onChange={(listPrice) => onPatch({ listPrice })} />
        <MoneyField label="After-repair value" value={lead.arv} onChange={(arv) => onPatch({ arv })} />
        <MoneyField label="Repairs" value={lead.repairs} onChange={(repairs) => onPatch({ repairs })} />
      </div>
      <div className="assist">
        <button type="button" onClick={() => onPatch({ repairs: repairGuess(lead) })}>Use a repair guess</button>
        {lead.sqft ? (
          <CompButton sqft={lead.sqft} onApply={(arv) => onPatch({ arv })} />
        ) : null}
        {lead.url && <a href={lead.url} target="_blank" rel="noreferrer">Open listing</a>}
      </div>
      <p className="fine">Identify yourself as an investor. Call only numbers you have a lawful reason to dial.</p>

      <section className="why">
        <h2>Why call</h2>
        <ul>
          {why.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </section>

      <section className="script">
        <header>
          <h2>What to say</h2>
          <button type="button" onClick={() => onCopy('live', live)}>{copied === 'live' ? 'Copied' : 'Copy'}</button>
        </header>
        <p>{live}</p>
        <header>
          <h2>Voicemail</h2>
          <button type="button" onClick={() => onCopy('vm', vm)}>{copied === 'vm' ? 'Copied' : 'Copy'}</button>
        </header>
        <p>{vm}</p>
      </section>

      {lead.log.length > 0 && (
        <ol className="log">
          {lead.log.map((entry) => (
            <li key={entry.at}>
              <span>{STATUS_LABEL[entry.status]}</span>
              <time>{new Date(entry.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>
              {entry.note && <p>{entry.note}</p>}
            </li>
          ))}
        </ol>
      )}

      <label className="note">
        <span>Listing notes</span>
        <textarea value={lead.notes} rows={4} onChange={(event) => onPatch({ notes: event.target.value })} />
      </label>
      <button type="button" className="text-danger" onClick={onDelete}>Remove this lead</button>
    </article>
  )
}

function CompButton({ sqft, onApply }: { sqft: number; onApply: (arv: number) => void }) {
  const [ppsf, setPpsf] = useState('180')
  const value = Number(ppsf)
  return (
    <label className="comp">
      Comp $ / sqft
      <input inputMode="decimal" value={ppsf} onChange={(event) => setPpsf(event.target.value.replace(/[^0-9.]/g, ''))} />
      <button
        type="button"
        disabled={!Number.isFinite(value) || value <= 0}
        onClick={() => onApply(Math.round(sqft * value))}
      >
        Set ARV
      </button>
    </label>
  )
}

function Composer({
  raw,
  draft,
  settings,
  onRaw,
  onDraft,
  onRead,
  onPaste,
  onToggleFlag,
  onCancel,
  onAdd,
}: {
  raw: string
  draft: Draft
  settings: Settings
  onRaw: (value: string) => void
  onDraft: (draft: Draft) => void
  onRead: () => void
  onPaste: (text: string) => void
  onToggleFlag: (flag: string) => void
  onCancel: () => void
  onAdd: () => void
}) {
  const preview = priceDeal(draft, settings)
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault()
        onAdd()
      }}
    >
      <p className="kicker">New lead</p>
      <h2>Paste a listing</h2>
      <p className="lede">Zillow, Nextdoor, HUD, a county tax list, or a FSBO post. The desk pulls the price, distress, and a starting cash offer.</p>
      <textarea
        value={raw}
        rows={8}
        placeholder={'7744 Riffle Ln, Orlando, FL 32818\n$384,570 assessed · 4 bd · 2.5 ba · 2,363 sqft\nForeclosure auction. Sold as-is.'}
        onChange={(event) => onRaw(event.target.value)}
        onPaste={(event) => {
          const text = event.clipboardData.getData('text')
          if (!text.trim()) return
          event.preventDefault()
          onPaste(text)
        }}
      />
      <div className="assist">
        <button type="button" className="ghost" onClick={onRead} disabled={!raw.trim()}>Read listing</button>
      </div>
      <div className="fields">
        <Field wide label="Address" value={draft.address} onChange={(address) => onDraft({ ...draft, address })} />
        <Field label="City" value={draft.city} onChange={(city) => onDraft({ ...draft, city })} />
        <Field label="State" value={draft.state} onChange={(state) => onDraft({ ...draft, state: state.toUpperCase().slice(0, 2) })} />
        <Field label="ZIP" value={draft.zip} onChange={(zip) => onDraft({ ...draft, zip })} />
        <Field label="Owner" value={draft.owner} onChange={(owner) => onDraft({ ...draft, owner })} />
        <Field label="Phone" value={draft.phone} onChange={(phone) => onDraft({ ...draft, phone })} />
        <MoneyField label="List price" value={draft.listPrice} onChange={(listPrice) => onDraft({ ...draft, listPrice, arv: draft.arv || listPrice })} />
        <MoneyField label="After-repair value" value={draft.arv} onChange={(arv) => onDraft({ ...draft, arv })} />
        <MoneyField label="Repairs" value={draft.repairs} onChange={(repairs) => onDraft({ ...draft, repairs })} />
      </div>
      <label className="field">
        <span>Source</span>
        <select value={draft.source} onChange={(event) => onDraft({ ...draft, source: event.target.value as Source })}>
          {(Object.keys(SOURCE_LABEL) as Source[]).map((source) => (
            <option key={source} value={source}>{SOURCE_LABEL[source]}</option>
          ))}
        </select>
      </label>
      <div className="checkgrid">
        {FLAGS.map((flag) => (
          <label key={flag}>
            <input type="checkbox" checked={draft.flags.includes(flag)} onChange={() => onToggleFlag(flag)} />
            {flag}
          </label>
        ))}
      </div>
      {draft.address && (
        <p className="preview">
          {preview.offer > 0 ? `Starting cash offer ${money(preview.offer)}.` : 'Add an ARV to price the offer.'} You can change the buy box under Offer rules.
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="solid" disabled={!draft.address.trim()}>Add to today's calls</button>
      </div>
    </form>
  )
}
