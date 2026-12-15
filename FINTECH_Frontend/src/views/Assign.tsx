import { useState } from 'react'
import { daysUntil, matches } from '../format.ts'
import { names } from '../names.ts'
import { useCrm } from '../store.tsx'
import type { Line, Source } from '../types.ts'
import { LINES, SOURCES } from '../types.ts'
import { Empty } from '../ui.tsx'

type Bucket = 'All' | 'Unassigned' | 'Assigned'

export function Assign() {
  const crm = useCrm()
  const who = names(crm.data)
  const agents = crm.data.agents.filter((agent) => agent.active)
  const [agentId, setAgentId] = useState(agents[0]?.id ?? '')
  const [picked, setPicked] = useState<string[]>([])
  const [bucket, setBucket] = useState<Bucket>('Unassigned')
  const [source, setSource] = useState<'All' | Source>('All')
  const [product, setProduct] = useState<'All' | Line>('All')
  const [city, setCity] = useState('All')
  const cities = [...new Set(crm.book.leads.map((lead) => lead.city))].sort()
  const rows = crm.book.leads
    .filter((lead) => lead.status !== 'Converted' && lead.status !== 'Lost')
    .filter((lead) => (bucket === 'Unassigned' ? !lead.agentId : bucket === 'Assigned' ? Boolean(lead.agentId) : true))
    .filter((lead) => source === 'All' || lead.source === source)
    .filter((lead) => product === 'All' || lead.line === product)
    .filter((lead) => city === 'All' || lead.city === city)
    .filter((lead) => matches(crm.query, [lead.name, lead.phone, lead.city, lead.line, lead.source, who.agent(lead.agentId)]))
    .sort((a, b) => a.created.localeCompare(b.created))

  function toggle(id: string) {
    setPicked((ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]))
  }

  function assign() {
    if (picked.length === 0) return
    crm.assignLeads(picked, agentId)
    setPicked([])
  }

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>Assignment</span>
          <select className="filter-select" value={bucket} onChange={(event) => setBucket(event.target.value as Bucket)}>
            <option>Unassigned</option>
            <option>Assigned</option>
            <option>All</option>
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
          <span>City</span>
          <select className="filter-select" value={city} onChange={(event) => setCity(event.target.value)}>
            <option>All</option>
            {cities.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <select className="field" value={agentId} onChange={(event) => setAgentId(event.target.value)} aria-label="Assign to">
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name}
            </option>
          ))}
        </select>
        <button type="button" className="btn" onClick={assign} disabled={picked.length === 0}>
          Assign {picked.length || ''}
        </button>
        <button type="button" className="btn ghost" onClick={() => crm.distributeLeads()}>
          Round robin
        </button>
      </div>
      {rows.length === 0 ? (
        <Empty title="No leads in this filter">Unassigned leads appear here until an agent is chosen.</Empty>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th></th>
                <th>Name</th>
                <th>Product</th>
                <th>Source</th>
                <th>City</th>
                <th>Lead age</th>
                <th>Assigned to</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((lead) => {
                const age = Math.max(0, -daysUntil(lead.created))
                return (
                  <tr key={lead.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${lead.name}`}
                        checked={picked.includes(lead.id)}
                        onChange={() => toggle(lead.id)}
                      />
                    </td>
                    <td>
                      <button type="button" className="text-btn" onClick={() => crm.openFocus({ type: 'lead', id: lead.id })}>
                        {lead.name}
                      </button>
                    </td>
                    <td>{lead.line}</td>
                    <td>{lead.source}</td>
                    <td>{lead.city}</td>
                    <td>{age === 0 ? 'Today' : `${age} days`}</td>
                    <td>
                      <select
                        className="field"
                        aria-label={`Assigned to for ${lead.name}`}
                        value={lead.agentId}
                        onChange={(event) => crm.assignLead(lead.id, event.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {agents.map((agent) => (
                          <option key={agent.id} value={agent.id}>
                            {agent.name}
                          </option>
                        ))}
                      </select>
                    </td>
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
