import { useState } from 'react'
import { allows, deskKind } from '../access.ts'
import { formatDate, inr, matches } from '../format.ts'
import { names } from '../names.ts'
import { useCrm } from '../store.tsx'
import type { Line, Quotation, QuoteStatus } from '../types.ts'
import { LINES, QUOTE_STATUSES } from '../types.ts'
import { Badge, Empty, LinePill, StagePages, firstStage } from '../ui.tsx'
import { openWhatsApp, quoteLink, whatsappQuotes } from '../whatsapp.ts'

const QUOTE_PAGES = QUOTE_STATUSES.map((id) => ({ id, label: id }))

export function AgentDeals() {
  const crm = useCrm()
  const who = names(crm.data)
  const [status, setStatus] = useState(crm.preset === 'quotes:sent' ? 'Sent' : 'All')
  const [insurer, setInsurer] = useState('All')
  const [product, setProduct] = useState<'All' | Line>('All')
  const rows = crm.book.quotations.filter((quote) => {
    const proposal = crm.data.proposals.find((item) => item.quotationId === quote.id)
    const shown = proposal?.status ?? quote.status
    if (status === 'Sent' ? quote.status !== 'Sent' : status !== 'All' && shown !== status) return false
    if (insurer !== 'All' && quote.insurerId !== insurer) return false
    if (product !== 'All' && quote.line !== product) return false
    return matches(crm.query, [personName(quote, crm.data.leads, who), shown, quote.line, who.insurer(quote.insurerId), who.product(quote.productId)])
  })
  const statuses = [...new Set(crm.book.quotations.map((quote) => crm.data.proposals.find((item) => item.quotationId === quote.id)?.status ?? quote.status))]

  const rejected = crm.book.proposals.filter((proposal) => proposal.status === 'Rejected')

  return (
    <div className="stack">
      {rejected.length > 0 ? (
        <section className="panel pad">
          <h2>Insurer rejected</h2>
          <ul className="plain">
            {rejected.map((proposal) => {
              const quote = crm.data.quotations.find((item) => item.id === proposal.quotationId)
              return (
                <li key={proposal.id}>
                  <span>
                    <strong>{quote ? personName(quote, crm.data.leads, who) : 'Customer'}</strong>
                    <small>{proposal.note || 'The insurer declined this plan.'}</small>
                  </span>
                  <button
                    type="button"
                    className="btn tiny"
                    onClick={() => crm.openModal({ type: 'quote', leadId: proposal.leadId, customerId: proposal.customerId })}
                  >
                    Offer another plan
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
      <div className="filters">
        <label className="filter-line">
          <span>Status</span>
          <select className="filter-select" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option>All</option>
            {(statuses.includes('Sent') ? statuses : ['Sent', ...statuses]).map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Insurer</span>
          <select className="filter-select" value={insurer} onChange={(event) => setInsurer(event.target.value)}>
            <option value="All">All insurers</option>
            {crm.data.insurers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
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
      </div>
      {rows.length === 0 ? (
        <Empty title="No quotes in this filter">Sent quotes and proposals on your book show up here.</Empty>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Insurer</th>
                <th>Plan</th>
                <th className="money">Sum insured</th>
                <th className="money">Premium</th>
                <th>Status</th>
                <th>Documents</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((quote) => {
                const proposal = crm.data.proposals.find((item) => item.quotationId === quote.id)
                const customer = crm.data.customers.find((item) => item.id === quote.customerId)
                const lead = crm.data.leads.find((item) => item.id === quote.leadId)
                const documents = customer?.govId || lead?.govId || customer?.kyc === 'Verified' ? 'On file' : 'Not uploaded'
                return (
                  <tr
                    key={quote.id}
                    onClick={() => {
                      if (quote.customerId) crm.openFocus({ type: 'customer', id: quote.customerId })
                      else if (lead) crm.openFocus({ type: 'lead', id: lead.id })
                    }}
                  >
                    <td>
                      <strong>{personName(quote, crm.data.leads, who)}</strong>
                    </td>
                    <td>{who.insurer(quote.insurerId)}</td>
                    <td>
                      {who.product(quote.productId)}
                      <small>{quote.line}</small>
                    </td>
                    <td className="money">{inr(quote.sumInsured)}</td>
                    <td className="money">{inr(quote.premium)}</td>
                    <td>
                      <Badge value={proposal?.status ?? quote.status} />
                    </td>
                    <td>{documents}</td>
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

export function Quotes() {
  const crm = useCrm()
  if (deskKind(crm.user) === 'agent') return <AgentDeals />
  return <QuoteBook />
}

function QuoteBook() {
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

  const compared = quoteComparisons(crm.book.quotations).filter((group) => {
    const person = personName(group[0], crm.data.leads, who)
    return matches(crm.query, [person, group[0].line, ...group.map((quote) => who.insurer(quote.insurerId))])
  })

  const accepted = crm.book.quotations.filter(
    (quote) => quote.status === 'Accepted' && !crm.data.proposals.some((proposal) => proposal.quotationId === quote.id),
  )

  return (
    <div className="stack">
      {crm.book.proposals.some((proposal) => proposal.status === 'Rejected') ? (
        <section className="panel pad">
          <h2>Insurer rejected</h2>
          <ul className="plain">
            {crm.book.proposals
              .filter((proposal) => proposal.status === 'Rejected')
              .map((proposal) => {
                const quote = crm.data.quotations.find((item) => item.id === proposal.quotationId)
                return (
                  <li key={proposal.id}>
                    <span>
                      <strong>{quote ? personName(quote, crm.data.leads, who) : 'Customer'}</strong>
                      <small>{proposal.note || 'The insurer declined this plan.'}</small>
                    </span>
                    <button
                      type="button"
                      className="btn tiny"
                      onClick={() => crm.openModal({ type: 'quote', leadId: proposal.leadId, customerId: proposal.customerId })}
                    >
                      Offer another plan
                    </button>
                  </li>
                )
              })}
          </ul>
        </section>
      ) : null}
      {accepted.length > 0 ? (
        <section className="panel pad">
          <h2>Customer accepted</h2>
          <ul className="plain">
            {accepted.map((quote) => (
              <li key={quote.id}>
                <span>
                  <strong>{personName(quote, crm.data.leads, who)}</strong>
                  <small>
                    {quote.line} · {inr(quote.premium)}. Upload the documents and submit the proposal.
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {compared.length > 0 ? (
        <section className="panel compare">
          <header className="panel-head">
            <h2>Quote comparison</h2>
          </header>
          {compared.map((group) => {
            const cheapest = Math.min(...group.map((quote) => quote.premium))
            const person = personName(group[0], crm.data.leads, who)
            return (
              <article key={`${group[0].leadId ?? group[0].customerId}-${group[0].line}`} className="compare-set">
                <p>
                  <strong>{person}</strong>
                  <small>{group[0].line}</small>
                </p>
                <div className="compare-grid">
                  {group.map((quote) => (
                    <div key={quote.id} className={quote.premium === cheapest ? 'compare-offer low' : 'compare-offer'}>
                      <strong>{who.insurer(quote.insurerId)}</strong>
                      <small>{who.product(quote.productId)}</small>
                      <b>{inr(quote.premium)}</b>
                      <small>Sum insured {inr(quote.sumInsured)}</small>
                      <Badge value={quote.status} />
                      {sales && quote.status === 'Sent' ? (
                        <button type="button" className="btn tiny" onClick={() => crm.setQuoteStatus(quote.id, 'Accepted')}>
                          Pick this quote
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </article>
            )
          })}
        </section>
      ) : null}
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
                      className="btn ghost tiny"
                      onClick={() => {
                        const lead = crm.data.leads.find((item) => item.id === quote.leadId)
                        const customer = crm.data.customers.find((item) => item.id === quote.customerId)
                        const phone = customer?.phone ?? lead?.phone ?? ''
                        const name = customer?.name ?? lead?.name ?? 'there'
                        const link = quote.customerId
                          ? quoteLink('customer', quote.customerId)
                          : quote.leadId
                            ? quoteLink('lead', quote.leadId)
                            : ''
                        const url = link ? whatsappQuotes(phone, name, link) : ''
                        if (url) openWhatsApp(url)
                      }}
                    >
                      Share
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

function personName(
  quote: Quotation,
  leads: { id: string; name: string }[],
  who: { customer: (id: string) => string },
) {
  if (quote.customerId) return who.customer(quote.customerId)
  return leads.find((lead) => lead.id === quote.leadId)?.name ?? 'Prospect'
}

function quoteComparisons(quotes: Quotation[]) {
  const open = quotes.filter((quote) => quote.status === 'Draft' || quote.status === 'Sent' || quote.status === 'Accepted')
  const groups = new Map<string, Quotation[]>()
  for (const quote of open) {
    const key = `${quote.customerId ?? quote.leadId ?? quote.id}:${quote.line}`
    const list = groups.get(key) ?? []
    list.push(quote)
    groups.set(key, list)
  }
  return [...groups.values()].filter((list) => new Set(list.map((quote) => quote.insurerId)).size > 1)
}
