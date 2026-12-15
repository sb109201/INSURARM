import { useState } from 'react'
import { allows } from '../access.ts'
import { daysUntil, formatDate, inr, matches } from '../format.ts'
import { names } from '../names.ts'
import { BLOCK, issueBlockers } from '../rules.ts'
import { useCrm } from '../store.tsx'
import type { Line, PolicyStatus } from '../types.ts'
import { LINES, POLICY_STATUSES } from '../types.ts'
import { Badge, Empty, LinePill, StagePages, firstStage } from '../ui.tsx'

const POLICY_PAGES = POLICY_STATUSES.map((id) => ({ id, label: id }))

export function Policies() {
  const crm = useCrm()
  const who = names(crm.data)
  const sales = allows(crm.user, 'policies.issue_record')
  const [line, setLine] = useState<'All' | Line>('All')
  const count = (id: PolicyStatus) => crm.book.policies.filter((policy) => policy.status === id).length
  const [status, setStatus] = useState<PolicyStatus>(() => firstStage(POLICY_PAGES, count))
  const ready = crm.book.quotations.filter((quote) => issueBlockers(crm.book, quote).length === 0)
  const blocked = crm.book.quotations.filter((quote) => {
    const reasons = issueBlockers(crm.book, quote)
    return quote.status === 'Accepted' && reasons.length > 0 && !reasons.includes(BLOCK.issued)
  })
  const rows = crm.book.policies
    .filter((policy) => (line === 'All' ? true : policy.line === line))
    .filter((policy) => policy.status === status)
    .filter((policy) =>
      matches(crm.query, [policy.number, who.customer(policy.customerId), policy.line, policy.cover, who.insurer(policy.insurerId)]),
    )
    .sort((a, b) => a.end.localeCompare(b.end))

  return (
    <div className="stack">
      {sales ? (
        <section className="panel">
          <header className="panel-head">
            <h2>Issuance queue</h2>
            <span className="quiet">Accepted quote, premium received, KYC verified, consent on file</span>
          </header>
          {ready.length === 0 && blocked.length === 0 ? (
            <p className="quiet">Nothing is waiting for issuance.</p>
          ) : (
            <div className="queue">
              {ready.map((quote) => {
                const person = who.customer(quote.customerId)
                return (
                  <article key={quote.id} className="queue-card ready">
                    <div>
                      <strong>{person}</strong>
                      <small>
                        {who.product(quote.productId)} · {inr(quote.premium)}
                      </small>
                    </div>
                    <button type="button" className="btn primary tiny" onClick={() => crm.issuePolicy(quote.id)}>
                      Issue policy
                    </button>
                  </article>
                )
              })}
              {blocked.map((quote) => {
                const reasons = issueBlockers(crm.book, quote)
                const person =
                  (quote.customerId ? who.customer(quote.customerId) : '') ||
                  crm.data.leads.find((lead) => lead.id === quote.leadId)?.name ||
                  'Prospect'
                return (
                  <article key={quote.id} className="queue-card">
                    <div>
                      <strong>{person}</strong>
                      <small>{reasons.join(' · ')}</small>
                    </div>
                    <div className="actions-cell">
                      {reasons.includes(BLOCK.customer) && quote.leadId ? (
                        <button type="button" className="btn tiny" onClick={() => crm.openModal({ type: 'convert', leadId: quote.leadId! })}>
                          Convert
                        </button>
                      ) : null}
                      {(reasons.includes(BLOCK.kyc) || reasons.includes(BLOCK.consent)) && quote.customerId ? (
                        <button
                          type="button"
                          className="btn ghost tiny"
                          onClick={() => crm.openFocus({ type: 'customer', id: quote.customerId! })}
                        >
                          Open customer
                        </button>
                      ) : null}
                      {reasons.includes(BLOCK.premium) && quote.customerId ? (
                        <button
                          type="button"
                          className="btn tiny"
                          onClick={() => crm.openModal({ type: 'payment', quotationId: quote.id })}
                        >
                          Record premium
                        </button>
                      ) : null}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      ) : null}

      <div className="filters">
        <label className="filter-line">
          <span>Line</span>
          <select className="filter-select" value={line} onChange={(event) => setLine(event.target.value as 'All' | Line)}>
            <option value="All">All lines</option>
            {LINES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <StagePages label="Policy stage" stages={POLICY_PAGES} value={status} onChange={setStatus} count={count} />
      </div>

      {rows.length === 0 ? (
        <Empty title={`No policies on ${status}`}>This page only shows that stage.</Empty>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Policy</th>
                <th>Customer</th>
                <th>Insurer</th>
                <th className="money">Premium</th>
                <th>Expires</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((policy) => {
                const days = daysUntil(policy.end)
                return (
                  <tr
                    key={policy.id}
                    className={policy.status === 'Active' && days <= 30 && days >= 0 ? 'urgent' : undefined}
                    onClick={() => crm.openFocus({ type: 'policy', id: policy.id })}
                  >
                    <td>
                      <strong>{policy.number}</strong>
                      <small>{policy.cover}</small>
                    </td>
                    <td>
                      {who.customer(policy.customerId)}
                      {policy.nominee ? <small>Nominee {policy.nominee.name}</small> : null}
                    </td>
                    <td>
                      <LinePill line={policy.line} />
                      <small>{who.insurer(policy.insurerId)}</small>
                    </td>
                    <td className="money">{inr(policy.premium)}</td>
                    <td>
                      {formatDate(policy.end)}
                      {policy.status === 'Active' && days >= 0 ? <small>{days === 0 ? 'Due today' : `${days} days`}</small> : null}
                    </td>
                    <td>
                      <Badge value={policy.status} />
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
