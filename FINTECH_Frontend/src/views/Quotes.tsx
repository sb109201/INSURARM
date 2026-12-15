import { useState } from 'react'
import { allows } from '../access.ts'
import { formatDate, inr, matches } from '../format.ts'
import { names } from '../names.ts'
import { useCrm } from '../store.tsx'
import type { QuoteStatus } from '../types.ts'
import { QUOTE_STATUSES } from '../types.ts'
import { Badge, Empty, LinePill, StagePages, firstStage } from '../ui.tsx'

const QUOTE_PAGES = QUOTE_STATUSES.map((id) => ({ id, label: id }))

export function Quotes() {
  const crm = useCrm()
  const who = names(crm.data)
  const sales = allows(crm.user, 'quotes.manage')
  const count = (id: QuoteStatus) => crm.book.quotations.filter((quote) => quote.status === id).length
  const [status, setStatus] = useState<QuoteStatus>(() => firstStage(QUOTE_PAGES, count))
  const rows = crm.book.quotations.filter((quote) => quote.status === status).filter((quote) => {
    const person =
      (quote.customerId ? who.customer(quote.customerId) : undefined) ??
      crm.data.leads.find((lead) => lead.id === quote.leadId)?.name
    return matches(crm.query, [person, quote.line, quote.status, who.insurer(quote.insurerId), who.product(quote.productId)])
  })

  return (
    <div className="stack">
      <StagePages label="Quotation stage" stages={QUOTE_PAGES} value={status} onChange={setStatus} count={count} />
      {rows.length === 0 ? (
        <Empty title={`No quotations on ${status}`}>This page only shows that stage.</Empty>
      ) : (
    <div className="table-wrap panel">
      <table>
        <thead>
          <tr>
            <th>For</th>
            <th>Product</th>
            <th>Status</th>
            <th className="money">Premium</th>
            <th className="money">Sum insured</th>
            <th>Valid until</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((quote) => {
            const person =
              (quote.customerId ? who.customer(quote.customerId) : '') ||
              crm.data.leads.find((lead) => lead.id === quote.leadId)?.name ||
              '—'
            return (
              <tr key={quote.id}>
                <td>
                  <strong>{person}</strong>
                  <small>{who.agent(quote.agentId)}</small>
                </td>
                <td>
                  <LinePill line={quote.line} />
                  <small>
                    {who.insurer(quote.insurerId)} · {who.product(quote.productId)}
                  </small>
                </td>
                <td>
                  <Badge value={quote.status} />
                </td>
                <td className="money">{inr(quote.premium)}</td>
                <td className="money">{inr(quote.sumInsured)}</td>
                <td>{formatDate(quote.validUntil)}</td>
                <td className="actions-cell">
                  {sales && quote.status === 'Draft' ? (
                    <button type="button" className="btn tiny" onClick={() => crm.setQuoteStatus(quote.id, 'Sent' satisfies QuoteStatus)}>
                      Send
                    </button>
                  ) : null}
                  {sales && quote.status === 'Sent' ? (
                    <button
                      type="button"
                      className="btn primary tiny"
                      onClick={() => crm.setQuoteStatus(quote.id, 'Accepted' satisfies QuoteStatus)}
                    >
                      Accept
                    </button>
                  ) : null}
                  {sales && (quote.status === 'Draft' || quote.status === 'Sent') ? (
                    <button
                      type="button"
                      className="btn ghost tiny"
                      onClick={() => crm.setQuoteStatus(quote.id, 'Declined' satisfies QuoteStatus)}
                    >
                      Decline
                    </button>
                  ) : null}
                  {sales && quote.status === 'Sent' ? (
                    <button
                      type="button"
                      className="btn ghost tiny"
                      onClick={() => crm.setQuoteStatus(quote.id, 'Expired' satisfies QuoteStatus)}
                    >
                      Expire
                    </button>
                  ) : null}
                  {allows(crm.user, 'proposals.submit') &&
                  quote.status === 'Accepted' &&
                  !crm.data.proposals.some((proposal) => proposal.quotationId === quote.id) ? (
                    <button type="button" className="btn primary tiny" onClick={() => crm.submitProposal(quote.id)}>
                      Submit proposal
                    </button>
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
