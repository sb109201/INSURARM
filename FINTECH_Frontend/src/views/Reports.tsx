import { deskKind } from '../access.ts'
import { TODAY, formatDate, inr, inrCompact } from '../format.ts'
import { names } from '../names.ts'
import { persistency, metrics } from '../rules.ts'
import { useCrm } from '../store.tsx'
import { Meter } from '../ui.tsx'

export function Reports() {
  const crm = useCrm()
  if (deskKind(crm.user) === 'agent') return <MyPerformance />
  const stats = metrics(crm.book)
  const ratio = persistency(crm.book)
  const byInsurer = crm.data.insurers
    .map((insurer) => ({
      name: insurer.name,
      premium: crm.book.policies
        .filter((policy) => policy.insurerId === insurer.id && policy.status === 'Active')
        .reduce((sum, policy) => sum + policy.premium, 0),
    }))
    .filter((row) => row.premium > 0)

  function exportPolicies() {
    const header = ['Policy', 'Customer', 'Line', 'Premium', 'Status', 'Expires']
    const lines = crm.book.policies.map((policy) => {
      const customer = crm.book.customers.find((item) => item.id === policy.customerId)
      return [policy.number, customer?.name ?? '', policy.line, String(policy.premium), policy.status, policy.end]
    })
    const csv = [header, ...lines].map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'pyro-policies.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="stack">
      <p className="quiet">Demo figures from the book in this browser. They are not a live insurer feed.</p>
      <section className="stats">
        <article className="stat">
          <span>Customers</span>
          <strong>{stats.customers}</strong>
        </article>
        <article className="stat">
          <span>Active policies</span>
          <strong>{stats.activePolicies}</strong>
        </article>
        <article className="stat">
          <span>Premium in force</span>
          <strong>{inrCompact(stats.premiumInForce)}</strong>
        </article>
        <article className="stat">
          <span>Persistency</span>
          <strong>{ratio.rate === null ? '—' : `${Math.round(ratio.rate * 100)}%`}</strong>
        </article>
      </section>
      <div className="table-wrap panel">
        <table>
          <thead>
            <tr>
              <th>Product line</th>
              <th className="money">Premium in force</th>
            </tr>
          </thead>
          <tbody>
            {stats.byLine.map((row) => (
              <tr key={row.line}>
                <td>{row.line}</td>
                <td className="money">{inrCompact(row.premium)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-wrap panel">
        <table>
          <thead>
            <tr>
              <th>Agent</th>
              <th className="money">Premium in force</th>
            </tr>
          </thead>
          <tbody>
            {stats.byAgent.map((row) => (
              <tr key={row.agentId}>
                <td>{row.name}</td>
                <td className="money">{inrCompact(row.premium)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-wrap panel">
        <table>
          <thead>
            <tr>
              <th>Insurer</th>
              <th className="money">Premium in force</th>
            </tr>
          </thead>
          <tbody>
            {byInsurer.map((row) => (
              <tr key={row.name}>
                <td>{row.name}</td>
                <td className="money">{inrCompact(row.premium)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="panel pad">
        <h2>Claims and money</h2>
        <p>
          {stats.openClaims} open {stats.openClaims === 1 ? 'claim' : 'claims'} · reserve {inr(stats.reserve)} · collected {inr(stats.collected)} · still due {inr(stats.outstanding)}
        </p>
        <button type="button" className="btn" onClick={exportPolicies}>
          Export policies CSV
        </button>
      </section>
    </div>
  )
}

function MyPerformance() {
  const crm = useCrm()
  const who = names(crm.data)
  const calls = crm.book.activities.filter((item) => item.kind === 'Call').length
  const converted = crm.book.leads.filter((lead) => lead.status === 'Converted').length
  const lost = crm.book.leads.filter((lead) => lead.status === 'Lost').length
  const sold = crm.book.policies
    .filter((policy) => policy.status === 'Active' || policy.status === 'Issued')
    .reduce((sum, policy) => sum + policy.premium, 0)
  const target = crm.data.agents.find((agent) => agent.id === crm.user.agentId)?.target ?? 0
  const month = TODAY.slice(0, 7)
  const monthPaid = crm.book.payments.filter((payment) => payment.status === 'Paid' && payment.paidOn?.startsWith(month))

  return (
    <div className="stack">
      <section className="stats">
        <article className="stat">
          <span>Calls logged</span>
          <strong>{calls}</strong>
        </article>
        <article className="stat">
          <span>Converted</span>
          <strong>{converted}</strong>
        </article>
        <article className="stat">
          <span>Lost</span>
          <strong>{lost}</strong>
        </article>
        <article className="stat">
          <span>Premium sold</span>
          <strong>{inrCompact(sold)}</strong>
          <em>{target ? `Target ${inrCompact(target)}` : 'No target set'}</em>
        </article>
      </section>
      {target > 0 ? (
        <section className="panel">
          <header className="panel-head">
            <h2>Against target</h2>
          </header>
          <ul className="bars">
            <Meter label="Annual premium target" done={sold} goal={target} text={`${inrCompact(sold)} of ${inrCompact(target)}`} tone={sold >= target ? 'done' : 'progress'} />
          </ul>
        </section>
      ) : null}
      <div className="table-wrap panel">
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Paid on</th>
              <th className="money">Premium this month</th>
            </tr>
          </thead>
          <tbody>
            {monthPaid.length === 0 ? (
              <tr>
                <td colSpan={3}>No premium paid this month.</td>
              </tr>
            ) : (
              monthPaid.map((payment) => (
                <tr key={payment.id}>
                  <td>{who.customer(payment.customerId)}</td>
                  <td>{payment.paidOn ? formatDate(payment.paidOn) : '—'}</td>
                  <td className="money">{inr(payment.amount)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
