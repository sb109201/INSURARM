import { useEffect, useState } from 'react'
import { inr } from './format.ts'
import { names } from './names.ts'
import { useCrm } from './store.tsx'
import { LinePill } from './ui.tsx'

export function QuoteAccept({ kind, id }: { kind: 'lead' | 'customer'; id: string }) {
  const crm = useCrm()
  const who = names(crm.data)
  const person = kind === 'lead' ? crm.data.leads.find((item) => item.id === id) : crm.data.customers.find((item) => item.id === id)
  const [chosen, setChosen] = useState('')

  useEffect(() => {
    document.title = person ? `Quotes · ${person.name}` : 'Quotes · Pyro'
  }, [person])

  if (!person) {
    return (
      <main className="kyc-page">
        <section className="kyc-card">
          <h1>Quotes</h1>
          <p>This link does not match a person on this desk.</p>
        </section>
      </main>
    )
  }

  const offers = crm.data.quotations.filter((quote) => {
    if (quote.status !== 'Sent' && quote.status !== 'Accepted') return false
    return kind === 'customer' ? quote.customerId === id : quote.leadId === id
  })

  return (
    <main className="kyc-page">
      <section className="kyc-card">
        <h1>Choose a quote</h1>
        <p>
          {person.name}, these are the quotes prepared for you. Accepting one tells your agent immediately.
        </p>
        {offers.length === 0 ? <p>No quote is waiting for a decision.</p> : null}
        <ul className="plain">
          {offers.map((quote) => (
            <li key={quote.id}>
              <span>
                <strong>
                  {who.insurer(quote.insurerId)} · {who.product(quote.productId)}
                </strong>
                <small>
                  <LinePill line={quote.line} /> {inr(quote.premium)} · cover {inr(quote.sumInsured)}
                </small>
              </span>
              {quote.status === 'Accepted' ? (
                <strong>Accepted</strong>
              ) : (
                <button
                  type="button"
                  className="btn tiny"
                  onClick={() => {
                    crm.acceptQuote(quote.id)
                    setChosen(quote.id)
                  }}
                >
                  Accept
                </button>
              )}
            </li>
          ))}
        </ul>
        {chosen ? <p>Accepted. Your agent has been told.</p> : null}
      </section>
    </main>
  )
}
