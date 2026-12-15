import { useState } from 'react'
import { TODAY, formatDate, matches } from '../format.ts'
import { useCrm } from '../store.tsx'
import type { Lead } from '../types.ts'
import { Empty } from '../ui.tsx'

type When = 'Due' | 'Overdue' | 'Today' | 'Upcoming'

export function FollowUps() {
  const crm = useCrm()
  const [when, setWhen] = useState<When>(crm.preset === 'followups:due' ? 'Due' : 'Today')
  const rows = crm.book.leads
    .filter((lead) => lead.followUp && lead.status !== 'Converted' && lead.status !== 'Lost')
    .filter((lead) => {
      if (when === 'Due') return lead.followUp! <= TODAY
      if (when === 'Overdue') return lead.followUp! < TODAY
      if (when === 'Today') return lead.followUp === TODAY
      return lead.followUp! > TODAY
    })
    .filter((lead) => matches(crm.query, [lead.name, lead.phone, lead.requirement, lead.line]))
    .sort((a, b) => (a.followUp ?? '').localeCompare(b.followUp ?? ''))

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>When</span>
          <select className="filter-select" value={when} onChange={(event) => setWhen(event.target.value as When)}>
            <option>Due</option>
            <option>Overdue</option>
            <option>Today</option>
            <option>Upcoming</option>
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <Empty title={`No ${when.toLowerCase()} follow-ups`}>Callbacks you set show up here.</Empty>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Reason</th>
                <th>Due</th>
                <th>Attempts</th>
                <th>Last note</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((lead) => (
                <tr key={lead.id} onClick={() => crm.openFocus({ type: 'lead', id: lead.id })}>
                  <td>
                    <strong>{lead.name}</strong>
                    <small>{lead.phone}</small>
                  </td>
                  <td>{lead.requirement}</td>
                  <td>{formatDate(lead.followUp ?? '')}</td>
                  <td>{lead.attempts ?? 0}</td>
                  <td>{lastNote(crm.book.activities, lead)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function lastNote(activities: { entity: string; entityId: string; at: string; body: string }[], lead: Lead) {
  const note = activities
    .filter((item) => item.entity === 'lead' && item.entityId === lead.id)
    .sort((a, b) => b.at.localeCompare(a.at))[0]
  return note?.body ?? '—'
}
