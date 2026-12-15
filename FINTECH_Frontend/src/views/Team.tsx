import { allows } from '../access.ts'
import { inr, matches, pct } from '../format.ts'
import { names } from '../names.ts'
import { useCrm } from '../store.tsx'
import { Badge } from '../ui.tsx'
import { Leaderboard } from './Leaderboard.tsx'

export function Team() {
  const crm = useCrm()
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
