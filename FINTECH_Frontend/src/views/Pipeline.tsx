import { useState } from 'react'
import { TODAY, daysUntil, inr, matches } from '../format.ts'
import { names } from '../names.ts'
import { useCrm } from '../store.tsx'
import { LEAD_STATUSES } from '../types.ts'
import type { Lead, LeadStatus } from '../types.ts'
import { Badge, Empty } from '../ui.tsx'

function daysInStage(lead: Lead) {
  return Math.max(0, -daysUntil(lead.created))
}

function stuckOver3(lead: Lead) {
  if (lead.status === 'Converted' || lead.status === 'Lost') return false
  if (daysInStage(lead) <= 3) return false
  return lead.status === 'New' || Boolean(lead.followUp && lead.followUp < TODAY)
}

export function Pipeline() {
  const crm = useCrm()
  const who = names(crm.data)
  const [agentId, setAgentId] = useState('All')
  const [stage, setStage] = useState<'All' | LeadStatus>(crm.preset === 'pipeline:converted' ? 'Converted' : 'All')
  const [when, setWhen] = useState(crm.preset === 'pipeline:today' ? 'Today' : 'All')
  const [stuckOnly, setStuckOnly] = useState(false)
  const rows = crm.book.leads
    .filter((lead) => agentId === 'All' || lead.agentId === agentId)
    .filter((lead) => stage === 'All' || lead.status === stage)
    .filter((lead) => when === 'All' || (lead.followUp === TODAY && lead.status !== 'Converted' && lead.status !== 'Lost'))
    .filter((lead) => !stuckOnly || stuckOver3(lead))
    .filter((lead) => matches(crm.query, [lead.name, lead.city, lead.line, lead.status, who.agent(lead.agentId)]))
    .sort((a, b) => daysInStage(b) - daysInStage(a))

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>When</span>
          <select className="filter-select" value={when} onChange={(event) => setWhen(event.target.value)}>
            <option>All</option>
            <option>Today</option>
          </select>
        </label>
        <label className="filter-line">
          <span>Agent</span>
          <select className="filter-select" value={agentId} onChange={(event) => setAgentId(event.target.value)}>
            <option value="All">All agents</option>
            {crm.data.agents
              .filter((agent) => agent.active)
              .map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Stage</span>
          <select className="filter-select" value={stage} onChange={(event) => setStage(event.target.value as 'All' | LeadStatus)}>
            <option value="All">All stages</option>
            {LEAD_STATUSES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={stuckOnly} onChange={(event) => setStuckOnly(event.target.checked)} />
          Stuck over 3 days
        </label>
      </div>
      {rows.length === 0 ? (
        <Empty title="No leads in this filter">Open the stages, or clear the stuck filter.</Empty>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Lead</th>
                <th>Agent</th>
                <th>Stage</th>
                <th>Days in stage</th>
                <th className="money">Expected premium</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((lead) => {
                const quote = crm.book.quotations.find((item) => item.leadId === lead.id || (lead.customerId && item.customerId === lead.customerId))
                return (
                  <tr key={lead.id} onClick={() => crm.openFocus({ type: 'lead', id: lead.id })}>
                    <td>
                      <strong>{lead.name}</strong>
                      {stuckOver3(lead) ? <Badge value="Stuck" /> : null}
                    </td>
                    <td>{lead.agentId ? who.agent(lead.agentId) : 'Unassigned'}</td>
                    <td>
                      <Badge value={lead.status} />
                    </td>
                    <td>{daysInStage(lead)}</td>
                    <td className="money">{quote ? inr(quote.premium) : '—'}</td>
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
