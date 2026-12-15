import { useState } from 'react'
import { TODAY, formatDate, matches } from '../format.ts'
import { names } from '../names.ts'
import { allows } from '../access.ts'
import { leadScore } from '../rules.ts'
import { useCrm } from '../store.tsx'
import type { Lead, LeadStatus } from '../types.ts'
import { LEAD_STATUSES } from '../types.ts'
import { Empty, LEAD_PROGRESS, LinePill, StagePages, TaskProgress, WhatsApp, firstStage } from '../ui.tsx'
import { kycLink, openWhatsApp, whatsappKyc } from '../whatsapp.ts'

const OPEN_LEADS: LeadStatus[] = ['New', 'Contacted', 'Follow-up', 'Quoted']
type LeadPage = 'Pending' | LeadStatus
const LEAD_PAGES: { id: LeadPage; label: string }[] = [
  { id: 'Pending', label: 'Pending' },
  ...LEAD_STATUSES.map((id) => ({ id, label: id })),
]

export function Leads() {
  const crm = useCrm()
  const who = names(crm.data)
  const count = (id: LeadPage) =>
    crm.book.leads.filter((lead) => (id === 'Pending' ? OPEN_LEADS.includes(lead.status) : lead.status === id)).length
  const [status, setStatus] = useState<LeadPage>(() => firstStage(LEAD_PAGES, count))
  const rows = crm.book.leads
    .filter((lead) => (status === 'Pending' ? OPEN_LEADS.includes(lead.status) : lead.status === status))
    .filter((lead) => matches(crm.query, [lead.name, lead.phone, lead.city, lead.email, lead.requirement, lead.line]))
    .sort((a, b) => leadScore(b) - leadScore(a))

  return (
    <div className="stack">
      <StagePages label="Lead stage" stages={LEAD_PAGES} value={status} onChange={setStatus} count={count} />
      {status === 'Pending' ? (
        <PendingLeads leads={rows} />
      ) : rows.length === 0 ? (
        <Empty title={`No leads on ${status}`}>This page only shows that stage.</Empty>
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
        <h2>Pending leads</h2>
        <p>Click to work the next lead. One at a time.</p>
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
          </p>
          <div className="actions-cell">
            {current.status === 'New' ? (
              <button type="button" className="btn tiny" onClick={() => crm.markContacted(current.id)}>
                Mark contacted
              </button>
            ) : null}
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
