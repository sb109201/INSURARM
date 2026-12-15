import { useState } from 'react'
import { daysUntil, formatDate, inr, matches } from '../format.ts'
import { names } from '../names.ts'
import { allows, deskKind } from '../access.ts'
import { useCrm } from '../store.tsx'
import type { ReminderWindow } from '../types.ts'
import { Badge } from '../ui.tsx'
import { openWhatsApp, whatsappRenewal, whatsappRenewalQuote } from '../whatsapp.ts'

export function Renewals() {
  const crm = useCrm()
  if (deskKind(crm.user) === 'agent') return <AgentRenewals />
  return <TeamRenewals />
}

function AgentRenewals() {
  const crm = useCrm()
  const who = names(crm.data)
  const [window, setWindow] = useState<'All' | ReminderWindow>(crm.preset === 'renewals:30' ? 30 : crm.preset === 'renewals:risk' ? 7 : 'All')
  const [status, setStatus] = useState(crm.preset === 'renewals:risk' ? 'At risk' : 'All')
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const canBind = allows(crm.user, 'policies.renew')
  const rows = crm.book.policies
    .filter((policy) => policy.status === 'Active')
    .map((policy) => {
      const days = daysUntil(policy.end)
      const stage = days <= 7 ? 'At risk' : days <= 15 ? 'Call and quote' : 'Task'
      return { policy, days, stage }
    })
    .filter((row) => row.days >= 0 && row.days <= 30)
    .filter((row) => crm.book.reminders.some((reminder) => reminder.policyId === row.policy.id && reminder.status === 'Open'))
    .filter((row) => (window === 'All' ? true : row.days <= window))
    .filter((row) => status === 'All' || row.stage === status)
    .filter((row) => matches(crm.query, [row.policy.number, who.customer(row.policy.customerId), row.stage]))
    .sort((a, b) => a.days - b.days)

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>Window</span>
          <select className="filter-select" value={String(window)} onChange={(event) => setWindow(event.target.value === 'All' ? 'All' : (Number(event.target.value) as ReminderWindow))}>
            <option value="All">7, 15, and 30 days</option>
            <option value="7">7 days</option>
            <option value="15">15 days</option>
            <option value="30">30 days</option>
          </select>
        </label>
        <label className="filter-line">
          <span>Status</span>
          <select className="filter-select" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option>All</option>
            <option>Task</option>
            <option>Call and quote</option>
            <option>At risk</option>
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="quiet panel pad">No renewals in this window.</p>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Policy no.</th>
                <th>Expiry</th>
                <th>Days left</th>
                <th className="money">Premium</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const customer = crm.book.customers.find((item) => item.id === row.policy.customerId)
                const message = customer
                  ? {
                      phone: customer.phone,
                      name: customer.name,
                      number: row.policy.number,
                      line: row.policy.line,
                      end: formatDate(row.policy.end),
                      premium: inr(row.policy.premium),
                    }
                  : null
                return (
                  <tr key={row.policy.id}>
                    <td>
                      <strong>{who.customer(row.policy.customerId)}</strong>
                    </td>
                    <td>
                      <button type="button" className="text-btn" onClick={() => crm.openFocus({ type: 'policy', id: row.policy.id })}>
                        {row.policy.number}
                      </button>
                    </td>
                    <td>{formatDate(row.policy.end)}</td>
                    <td>{row.days}</td>
                    <td className="money">{inr(row.policy.premium)}</td>
                    <td>
                      <Badge value={row.stage} />
                    </td>
                    <td className="actions-cell">
                      {row.stage === 'Call and quote' && customer ? (
                        <a className="btn ghost tiny" href={`tel:${customer.phone.replace(/\s/g, '')}`}>
                          Call
                        </a>
                      ) : null}
                      {row.stage === 'Call and quote' && message ? (
                        <button
                          type="button"
                          className="btn tiny"
                          onClick={() => {
                            const url = whatsappRenewalQuote(message.phone, message.name, message.number, message.line, message.end, message.premium)
                            if (url) openWhatsApp(url)
                          }}
                        >
                          Share quote
                        </button>
                      ) : null}
                      {row.stage === 'At risk' && message ? (
                        <button
                          type="button"
                          className="btn tiny"
                          onClick={() => {
                            const url = whatsappRenewal(message.phone, message.name, message.number, message.line, message.end, message.premium)
                            if (url) openWhatsApp(url)
                          }}
                        >
                          Remind customer
                        </button>
                      ) : null}
                      {canBind ? (
                        <button type="button" className="btn primary tiny" onClick={() => crm.openModal({ type: 'renew', policyId: row.policy.id })}>
                          Renew
                        </button>
                      ) : null}
                      {canBind ? (
                        <>
                          <input
                            aria-label="Reason the renewal was lost"
                            value={reasons[row.policy.id] ?? ''}
                            onChange={(event) => setReasons((current) => ({ ...current, [row.policy.id]: event.target.value }))}
                          />
                          <button type="button" className="btn danger tiny" onClick={() => crm.loseRenewal(row.policy.id, reasons[row.policy.id] ?? '')}>
                            Lost
                          </button>
                        </>
                      ) : null}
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

function TeamRenewals() {
  const crm = useCrm()
  const who = names(crm.data)
  const [agentId, setAgentId] = useState('All')
  const [window, setWindow] = useState<'All' | ReminderWindow>(crm.preset === 'renewals:30' ? 30 : crm.preset === 'renewals:risk' ? 7 : 'All')
  const [status, setStatus] = useState(crm.preset === 'renewals:risk' ? 'At risk' : 'All')
  const groups = crm.book.policies
    .filter((policy) => policy.status === 'Active')
    .filter((policy) => agentId === 'All' || policy.agentId === agentId)
    .map((policy) => {
      const days = daysUntil(policy.end)
      const stage = days <= 7 ? 'At risk' : days <= 15 ? 'Call and quote' : 'Task'
      return { policy, days, stage }
    })
    .filter((group) => group.days >= 0 && group.days <= 30)
    .filter((group) => crm.book.reminders.some((reminder) => reminder.policyId === group.policy.id && reminder.status === 'Open'))
    .filter((group) => (window === 'All' ? true : group.days <= window))
    .filter((group) => status === 'All' || group.stage === status)
    .filter((group) => matches(crm.query, [group.policy.number, who.customer(group.policy.customerId), group.stage, who.agent(group.policy.agentId)]))
    .sort((a, b) => a.days - b.days)

  return (
    <div className="stack">
      <div className="filters">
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
          <span>Days left</span>
          <select
            className="filter-select"
            value={String(window)}
            onChange={(event) => setWindow(event.target.value === 'All' ? 'All' : (Number(event.target.value) as ReminderWindow))}
          >
            <option value="All">7, 15, and 30 days</option>
            <option value="7">7 days</option>
            <option value="15">15 days</option>
            <option value="30">30 days</option>
          </select>
        </label>
        <label className="filter-line">
          <span>Status</span>
          <select className="filter-select" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option>All</option>
            <option>Task</option>
            <option>Call and quote</option>
            <option>At risk</option>
          </select>
        </label>
      </div>
      {groups.length === 0 ? (
        <p className="quiet panel pad">No open renewal tasks in this window.</p>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Agent</th>
                <th>Expiry</th>
                <th>Days left</th>
                <th className="money">Premium</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <tr key={group.policy.id} className={group.days <= 7 ? 'urgent' : undefined} onClick={() => crm.openFocus({ type: 'policy', id: group.policy.id })}>
                  <td>
                    <strong>{who.customer(group.policy.customerId)}</strong>
                  </td>
                  <td>{who.agent(group.policy.agentId)}</td>
                  <td>{formatDate(group.policy.end)}</td>
                  <td>{group.days}</td>
                  <td className="money">{inr(group.policy.premium)}</td>
                  <td>
                    <Badge value={group.stage} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
