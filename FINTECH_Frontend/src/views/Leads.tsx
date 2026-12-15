import { useState } from 'react'
import { TODAY, addDays, formatDate, formatWhen, matches } from '../format.ts'
import { names } from '../names.ts'
import { allows, deskKind } from '../access.ts'
import { leadScore } from '../rules.ts'
import { useCrm } from '../store.tsx'
import type { Lead, LeadStatus, Line, Source } from '../types.ts'
import { LEAD_STATUSES, LINES, SOURCES } from '../types.ts'
import { Empty, LEAD_PROGRESS, LinePill, StagePages, TaskProgress, WhatsApp, firstStage } from '../ui.tsx'
import { kycLink, openWhatsApp, whatsappChat, whatsappKyc } from '../whatsapp.ts'

const OPEN_LEADS: LeadStatus[] = ['New', 'Contacted', 'Follow-up', 'Quoted']
type LeadPage = 'Pending' | 'Unassigned' | 'Today' | 'Overdue' | 'KYC' | LeadStatus
const LEAD_PAGES: { id: LeadPage; label: string }[] = [
  { id: 'Pending', label: 'Pending' },
  { id: 'Unassigned', label: 'Unassigned' },
  { id: 'Today', label: 'Follow-ups today' },
  { id: 'Overdue', label: 'Overdue' },
  { id: 'KYC', label: 'KYC pending' },
  ...LEAD_STATUSES.map((id) => ({ id, label: id })),
]

function onLeadPage(lead: Lead, page: LeadPage) {
  const open = OPEN_LEADS.includes(lead.status)
  if (page === 'Pending') return open
  if (page === 'Unassigned') return open && !lead.agentId
  if (page === 'Today') return open && lead.followUp === TODAY
  if (page === 'Overdue') return open && Boolean(lead.followUp && lead.followUp < TODAY)
  if (page === 'KYC') return open && !lead.govId
  return lead.status === page
}

function lastTouch(activities: { entity: string; entityId: string; at: string; body: string }[], leadId: string) {
  return activities
    .filter((item) => item.entity === 'lead' && item.entityId === leadId)
    .sort((a, b) => b.at.localeCompare(a.at))[0]
}

function AgentLeads() {
  const crm = useCrm()
  const [layout, setLayout] = useState<'card' | 'list'>('card')
  const [stage, setStage] = useState<'All' | 'call-today' | LeadStatus>(crm.preset === 'leads:call-today' ? 'call-today' : 'All')
  const [product, setProduct] = useState<'All' | Line>('All')
  const [source, setSource] = useState<'All' | Source>('All')
  const rows = crm.book.leads
    .filter((lead) => {
      if (stage === 'All') return true
      if (stage === 'call-today') {
        const open = lead.status !== 'Converted' && lead.status !== 'Lost'
        return open && (lead.followUp === TODAY || (lead.status === 'New' && !lead.followUp))
      }
      return lead.status === stage
    })
    .filter((lead) => product === 'All' || lead.line === product)
    .filter((lead) => source === 'All' || lead.source === source)
    .filter((lead) => matches(crm.query, [lead.name, lead.phone, lead.city, lead.line, lead.source, lead.status]))
    .sort((a, b) => leadScore(b) - leadScore(a))

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>Layout</span>
          <select className="filter-select" value={layout} onChange={(event) => setLayout(event.target.value as 'card' | 'list')}>
            <option value="card">Card</option>
            <option value="list">List</option>
          </select>
        </label>
        <label className="filter-line">
          <span>Stage</span>
          <select className="filter-select" value={stage} onChange={(event) => setStage(event.target.value as 'All' | 'call-today' | LeadStatus)}>
            <option value="All">All stages</option>
            <option value="call-today">To call today</option>
            {LEAD_STATUSES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Product</span>
          <select className="filter-select" value={product} onChange={(event) => setProduct(event.target.value as 'All' | Line)}>
            <option value="All">All products</option>
            {LINES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Source</span>
          <select className="filter-select" value={source} onChange={(event) => setSource(event.target.value as 'All' | Source)}>
            <option value="All">All sources</option>
            {SOURCES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
      </div>
      {layout === 'card' ? (
        <PendingLeads leads={rows.filter((lead) => OPEN_LEADS.includes(lead.status))} />
      ) : rows.length === 0 ? (
        <Empty title="No leads in this filter">Change the stage, product, or source.</Empty>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Mobile</th>
                <th>Product</th>
                <th>Source</th>
                <th>Stage</th>
                <th>Last contact</th>
                <th>Next follow-up</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((lead) => {
                const touch = lastTouch(crm.book.activities, lead.id)
                return (
                  <tr key={lead.id} onClick={() => crm.openFocus({ type: 'lead', id: lead.id })}>
                    <td>
                      <strong>{lead.name}</strong>
                    </td>
                    <td>{lead.phone}</td>
                    <td>
                      <LinePill line={lead.line} />
                    </td>
                    <td>{lead.source}</td>
                    <td>{lead.status}</td>
                    <td>{touch ? formatWhen(touch.at) : '—'}</td>
                    <td>{lead.followUp ? formatDate(lead.followUp) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function Leads() {
  const crm = useCrm()
  if (deskKind(crm.user) === 'agent') return <AgentLeads />
  const who = names(crm.data)
  const count = (id: LeadPage) => crm.book.leads.filter((lead) => onLeadPage(lead, id)).length
  const [status, setStatus] = useState<LeadPage>(() => firstStage(LEAD_PAGES, count))
  const [board, setBoard] = useState(false)
  const rows = crm.book.leads
    .filter((lead) => onLeadPage(lead, status))
    .filter((lead) => matches(crm.query, [lead.name, lead.phone, lead.city, lead.email, lead.requirement, lead.line]))
    .sort((a, b) => leadScore(b) - leadScore(a))

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>Layout</span>
          <select className="filter-select" value={board ? 'board' : 'stages'} onChange={(event) => setBoard(event.target.value === 'board')}>
            <option value="stages">Stages</option>
            <option value="board">Board</option>
          </select>
        </label>
        {board ? null : <StagePages label="Lead stage" stages={LEAD_PAGES} value={status} onChange={setStatus} count={count} />}
      </div>
      {board ? (
        <LeadBoard />
      ) : (
        <>
      {status === 'Pending' ? (
        <PendingLeads leads={rows} />
      ) : rows.length === 0 ? (
        <Empty title={`No leads on ${status}`}>This view is a filter on the same lead book.</Empty>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Prospect</th>
                <th>Cover</th>
                <th>Progress</th>
                <th>Source</th>
                <th>Priority</th>
                <th>Advisor</th>
                <th>Follow-up</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((lead) => (
                <tr key={lead.id} onClick={() => crm.openFocus({ type: 'lead', id: lead.id })}>
                  <td>
                    <strong>{lead.name}</strong>
                    <small className="with-wa">
                      {lead.city} · {lead.phone}
                      <WhatsApp phone={lead.phone} name={lead.name} />
                    </small>
                  </td>
                  <td>
                    <LinePill line={lead.line} />
                  </td>
                  <td>
                    <TaskProgress steps={LEAD_PROGRESS} current={lead.status} />
                  </td>
                  <td>{lead.source}</td>
                  <td>{leadScore(lead)}</td>
                  <td>{who.agent(lead.agentId)}</td>
                  <td>{lead.followUp ? formatDate(lead.followUp) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {allows(crm.user, 'leads.assign') && status !== 'Pending' ? (
        <p className="quiet">Reassign a lead from its record when the agent has not followed up.</p>
      ) : null}
        </>
      )}
    </div>
  )
}

function LeadBoard() {
  const crm = useCrm()
  const leads = crm.book.leads.filter((lead) =>
    matches(crm.query, [lead.name, lead.phone, lead.city, lead.line, lead.status, lead.source]),
  )
  return (
    <div className="board-cols">
      {LEAD_STATUSES.map((status) => {
        const column = leads.filter((lead) => lead.status === status)
        return (
          <section key={status} className="board-col">
            <header>
              <strong>{status}</strong>
              <span>{column.length}</span>
            </header>
            {column.map((lead) => (
              <button key={lead.id} type="button" className="board-card" onClick={() => crm.openFocus({ type: 'lead', id: lead.id })}>
                <b>{lead.name}</b>
                <small>
                  {lead.city} · {lead.line}
                </small>
                <small>{lead.source}</small>
              </button>
            ))}
          </section>
        )
      })}
    </div>
  )
}

function byQueue(a: Lead, b: Lead) {
  const due = (lead: Lead) => (lead.followUp && lead.followUp <= TODAY ? 0 : 1)
  if (due(a) !== due(b)) return due(a) - due(b)
  const rank: Record<string, number> = { New: 0, 'Follow-up': 1, Contacted: 2, Quoted: 3 }
  if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status]
  return leadScore(b) - leadScore(a)
}

function PendingLeads({ leads }: { leads: Lead[] }) {
  const crm = useCrm()
  const who = names(crm.data)
  const queue = [...leads].sort(byQueue)
  const [seen, setSeen] = useState<string[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [showPending, setShowPending] = useState(false)
  const [later, setLater] = useState(addDays(TODAY, 1))
  const [reason, setReason] = useState('')
  const current = queue.find((lead) => lead.id === currentId) ?? null
  const waiting = queue.filter((lead) => !seen.includes(lead.id) && lead.id !== currentId)
  const fresh = queue.filter((lead) => lead.status === 'New')
  const progress = queue.filter((lead) => lead.status !== 'New')
  const converted = crm.book.leads.filter((lead) => lead.status === 'Converted').length

  function takeNext() {
    const next = waiting[0]
    if (!next) {
      setCurrentId(null)
      return
    }
    setSeen((ids) => (ids.includes(next.id) ? ids : [...ids, next.id]))
    setCurrentId(next.id)
  }

  return (
    <section className="pull">
      <header>
        <span className="pull-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M12 8v5l3 2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </span>
        <h2>{deskKind(crm.user) === 'agent' ? 'My Leads' : 'Pending leads'}</h2>
        <p>One lead at a time. Call, message, set the outcome, or snooze it.</p>
      </header>
      <strong className="pull-count">{waiting.length}</strong>
      <p className="quiet">{waiting.length === 0 ? 'No pending leads' : 'Still waiting'}</p>
      {current ? (
        <article className="pull-one">
          <div className="pull-one-head">
            <div>
              <b>{current.name}</b>
              <small className="with-wa">
                {current.city} · {current.phone}
                <WhatsApp phone={current.phone} name={current.name} />
              </small>
            </div>
            <LinePill line={current.line} />
          </div>
          <p>{current.requirement}</p>
          <p className="quiet">
            {current.status} · {who.agent(current.agentId)}
            {current.followUp ? ` · follow-up ${formatDate(current.followUp)}` : ''}
            {` · ${(current.attempts ?? 0)} of 5 tries`}
          </p>
          <div className="actions-cell">
            <a className="btn tiny" href={`tel:${current.phone.replace(/\s/g, '')}`}>
              Call
            </a>
            {whatsappChat(current.phone) ? (
              <button type="button" className="btn ghost tiny" onClick={() => openWhatsApp(whatsappChat(current.phone))}>
                WhatsApp
              </button>
            ) : null}
            <button type="button" className="btn tiny" onClick={() => crm.markInterested(current.id)}>
              Interested
            </button>
            <label className="filter-line">
              <span>Call later</span>
              <input type="date" value={later} min={addDays(TODAY, 1)} onChange={(event) => setLater(event.target.value)} />
            </label>
            <button
              type="button"
              className="btn ghost tiny"
              onClick={() => {
                crm.setFollowUp(current.id, later)
                takeNext()
              }}
            >
              Call later
            </button>
            <button
              type="button"
              className="btn ghost tiny"
              onClick={() => {
                crm.markNotConnected(current.id)
                takeNext()
              }}
            >
              Not connected
            </button>
            <label className="filter-line">
              <span>Not interested</span>
              <input value={reason} placeholder="Reason" onChange={(event) => setReason(event.target.value)} />
            </label>
            <button
              type="button"
              className="btn ghost tiny"
              onClick={() => {
                crm.markLost(current.id, reason)
                setReason('')
                takeNext()
              }}
            >
              Not interested
            </button>
            <button type="button" className="btn ghost tiny" onClick={() => crm.openFocus({ type: 'lead', id: current.id })}>
              Open record
            </button>
            <button
              type="button"
              className="btn ghost tiny"
              onClick={() => {
                const url = whatsappKyc(current.phone, current.name, kycLink('lead', current.id))
                if (url) openWhatsApp(url)
              }}
            >
              Send KYC
            </button>
          </div>
        </article>
      ) : null}
      <ul className="pull-stats">
        <li className="done">
          <span>Converted</span>
          <b>{converted}</b>
        </li>
        <li className="work">
          <span>In progress</span>
          <b>{progress.length}</b>
        </li>
        <li className="stack-stat">
          <button type="button" onClick={() => setShowPending((open) => !open)}>
            <span>Pending</span>
            <b>
              {fresh.length}
              <i aria-hidden="true">{showPending ? '˄' : '˅'}</i>
            </b>
          </button>
          {showPending ? (
            <ul>
              {fresh.length === 0 ? <li>No new leads.</li> : fresh.map((lead) => <li key={lead.id}>{lead.name}</li>)}
            </ul>
          ) : null}
        </li>
      </ul>
      <button type="button" className="btn pull-go" onClick={takeNext} disabled={waiting.length === 0}>
        {current ? 'Next lead' : 'Get lead'}
      </button>
    </section>
  )
}
