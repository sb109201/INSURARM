import { useState } from 'react'
import { allows, deskKind } from '../access.ts'
import { TODAY, inr, inrCompact, matches, pct } from '../format.ts'
import { names } from '../names.ts'
import { useCrm } from '../store.tsx'
import type { Line } from '../types.ts'
import { LINES } from '../types.ts'
import { Badge } from '../ui.tsx'
import { Leaderboard } from './Leaderboard.tsx'

export function Team() {
  const crm = useCrm()
  if (deskKind(crm.user) === 'sales') return <AgentCompare />
  const who = names(crm.data)
  const rows = crm.data.agents.map((agent) => {
    const premium = crm.data.policies
      .filter((policy) => policy.agentId === agent.id && policy.status === 'Active')
      .reduce((sum, policy) => sum + policy.premium, 0)
    const leads = crm.data.leads.filter(
      (lead) => lead.agentId === agent.id && lead.status !== 'Converted' && lead.status !== 'Lost',
    ).length
    const customers = crm.data.customers.filter((customer) => customer.agentId === agent.id).length
    const accrued = crm.data.commissions
      .filter((item) => item.agentId === agent.id && item.status === 'Accrued')
      .reduce((sum, item) => sum + item.amount, 0)
    const payable = crm.data.commissions
      .filter((item) => item.agentId === agent.id && item.status === 'Payable')
      .reduce((sum, item) => sum + item.amount, 0)
    const paid = crm.data.commissions
      .filter((item) => item.agentId === agent.id && item.status === 'Paid')
      .reduce((sum, item) => sum + item.amount, 0)
    return { agent, premium, leads, customers, accrued, payable, paid }
  })
  const lines = crm.data.commissions.filter((item) =>
    matches(crm.query, [who.agent(item.agentId), who.policy(item.policyId)?.number, item.status]),
  )

  return (
    <div className="stack">
      <Leaderboard data={crm.data} />
      <div className="table-wrap panel">
        <table>
          <thead>
            <tr>
              <th>Agent</th>
              <th>Region</th>
              <th>Open leads</th>
              <th>Customers</th>
              <th className="money">In-force premium</th>
              <th className="money">Accrued</th>
              <th className="money">Payable</th>
              <th className="money">Paid</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.agent.id}>
                <td>
                  <strong>{row.agent.name}</strong>
                  <small>{row.agent.phone}</small>
                </td>
                <td>{row.agent.region}</td>
                <td>{row.leads}</td>
                <td>{row.customers}</td>
                <td className="money">{inr(row.premium)}</td>
                <td className="money">{inr(row.accrued)}</td>
                <td className="money">{inr(row.payable)}</td>
                <td className="money">{inr(row.paid)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="panel">
        <header className="panel-head">
          <h2>Commission lines</h2>
          <span className="quiet">Accrued when a policy is issued. Payable, then paid.</span>
        </header>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Policy</th>
                <th>Agent</th>
                <th>Rate</th>
                <th className="money">Amount</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.id}>
                  <td>{who.policy(line.policyId)?.number ?? '—'}</td>
                  <td>{who.agent(line.agentId)}</td>
                  <td>{pct(line.rate)}</td>
                  <td className="money">{inr(line.amount)}</td>
                  <td>
                    <Badge value={line.status} />
                  </td>
                  <td className="actions-cell">
                    {allows(crm.user, 'commissions.manage') && line.status === 'Accrued' ? (
                      <button type="button" className="btn tiny" onClick={() => crm.setCommission(line.id, 'Payable')}>
                        Approve
                      </button>
                    ) : null}
                    {allows(crm.user, 'commissions.manage') && line.status === 'Payable' ? (
                      <button type="button" className="btn primary tiny" onClick={() => crm.setCommission(line.id, 'Paid')}>
                        Mark paid
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

type Period = 'Month' | 'Quarter' | 'All'

function inPeriod(iso: string, period: Period) {
  if (period === 'All') return true
  if (period === 'Month') return iso.startsWith(TODAY.slice(0, 7))
  const month = Number(TODAY.slice(5, 7))
  const start = month <= 3 ? '01' : month <= 6 ? '04' : month <= 9 ? '07' : '10'
  return iso.slice(0, 7) >= `${TODAY.slice(0, 4)}-${start}` && iso.startsWith(TODAY.slice(0, 4))
}

function periodTarget(annual: number, period: Period) {
  if (period === 'Month') return Math.round(annual / 12)
  if (period === 'Quarter') return Math.round(annual / 4)
  return annual
}

function AgentCompare() {
  const crm = useCrm()
  const [period, setPeriod] = useState<Period>('All')
  const [product, setProduct] = useState<'All' | Line>('All')
  const rows = crm.data.agents
    .filter((agent) => agent.active)
    .map((agent) => {
      const leads = crm.data.leads.filter(
        (lead) => lead.agentId === agent.id && (product === 'All' || lead.line === product) && inPeriod(lead.created, period),
      )
      const calls = crm.data.activities.filter((item) => {
        if (item.agentId !== agent.id || item.kind !== 'Call' || !inPeriod(item.at, period)) return false
        if (product === 'All') return true
        const lead = crm.data.leads.find((row) => row.id === item.entityId)
        return lead?.line === product
      }).length
      const quotes = crm.data.quotations.filter(
        (quote) => quote.agentId === agent.id && (product === 'All' || quote.line === product) && inPeriod(quote.created, period),
      ).length
      const policies = crm.data.policies.filter(
        (policy) =>
          policy.agentId === agent.id &&
          policy.status === 'Active' &&
          (product === 'All' || policy.line === product) &&
          inPeriod(policy.start, period),
      )
      const premium = policies.reduce((sum, policy) => sum + policy.premium, 0)
      const converted = leads.filter((lead) => lead.status === 'Converted').length
      const goal = periodTarget(agent.target, period)
      return { agent, leads: leads.length, calls, quotes, policies: policies.length, converted, premium, goal }
    })

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>Period</span>
          <select className="filter-select" value={period} onChange={(event) => setPeriod(event.target.value as Period)}>
            <option value="Month">This month</option>
            <option value="Quarter">This quarter</option>
            <option value="All">All</option>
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
      </div>
      <div className="table-wrap panel">
        <table>
          <thead>
            <tr>
              <th>Agent</th>
              <th>Leads</th>
              <th>Calls</th>
              <th>Quotes</th>
              <th>Policies</th>
              <th>Conversion %</th>
              <th className="money">Premium</th>
              <th>Target</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const rate = row.leads > 0 ? row.converted / row.leads : 0
              const width = row.goal > 0 ? Math.min(100, Math.round((row.premium / row.goal) * 100)) : 0
              const met = row.goal > 0 && row.premium >= row.goal
              return (
                <tr key={row.agent.id}>
                  <td>
                    <strong>{row.agent.name}</strong>
                  </td>
                  <td>{row.leads}</td>
                  <td>{row.calls}</td>
                  <td>{row.quotes}</td>
                  <td>{row.policies}</td>
                  <td>{row.leads > 0 ? pct(rate) : '—'}</td>
                  <td className="money">{inr(row.premium)}</td>
                  <td>
                    <span className="track" aria-label={`${inrCompact(row.premium)} of ${inrCompact(row.goal)}, ${met ? 'Done' : 'In progress'}`}>
                      <span className={`fill ${met ? 'done' : 'progress'}`} style={{ width: `${width}%` }} />
                    </span>
                    <small>
                      {inrCompact(row.premium)} of {inrCompact(row.goal)} · {met ? 'Done' : 'In progress'}
                    </small>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
