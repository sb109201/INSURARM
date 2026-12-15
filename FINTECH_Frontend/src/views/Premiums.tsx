import { useState } from 'react'
import { formatDate, inr, inrCompact, matches } from '../format.ts'
import { names } from '../names.ts'
import { allows } from '../access.ts'
import { useCrm } from '../store.tsx'
import type { PaymentStatus } from '../types.ts'
import { Badge, Empty, StagePages, firstStage } from '../ui.tsx'

const PAYMENT_PAGES: { id: PaymentStatus; label: string }[] = [
  { id: 'Due', label: 'Due' },
  { id: 'Overdue', label: 'Overdue' },
  { id: 'Paid', label: 'Paid' },
  { id: 'Refunded', label: 'Refunded' },
]

export function Premiums() {
  const crm = useCrm()
  const who = names(crm.data)
  const count = (id: PaymentStatus) => crm.book.payments.filter((payment) => payment.status === id).length
  const [status, setStatus] = useState<PaymentStatus>(() => firstStage(PAYMENT_PAGES, count))
  const rows = crm.book.payments
    .filter((payment) => payment.status === status)
    .filter((payment) =>
      matches(crm.query, [
        who.customer(payment.customerId),
        payment.receipt,
        payment.status,
        payment.mode,
        payment.policyId ? who.policy(payment.policyId)?.number : undefined,
      ]),
    )
  const collected = crm.book.payments.filter((payment) => payment.status === 'Paid').reduce((sum, payment) => sum + payment.amount, 0)
  const outstanding = crm.book.payments
    .filter((payment) => payment.status === 'Due' || payment.status === 'Overdue')
    .reduce((sum, payment) => sum + payment.amount, 0)

  return (
    <div className="stack">
      <div className="strip">
        <span>Received {inrCompact(collected)}</span>
        <span>Outstanding {inrCompact(outstanding)}</span>
      </div>
      <StagePages label="Premium stage" stages={PAYMENT_PAGES} value={status} onChange={setStatus} count={count} />
      {rows.length === 0 ? (
        <Empty title={`Nothing on ${status}`}>This page only shows that stage.</Empty>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Against</th>
                <th>Status</th>
                <th>Mode</th>
                <th>Receipt</th>
                <th>Date</th>
                <th className="money">Amount</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((payment) => {
                const policy = payment.policyId ? who.policy(payment.policyId) : undefined
                const quote = payment.quotationId ? who.quote(payment.quotationId) : undefined
                return (
                  <tr key={payment.id}>
                    <td>
                      <button
                        type="button"
                        className="text-btn"
                        onClick={() => crm.openFocus({ type: 'customer', id: payment.customerId })}
                      >
                        {who.customer(payment.customerId)}
                      </button>
                    </td>
                    <td>{policy?.number ?? (quote ? `${quote.line} quotation` : '—')}</td>
                    <td>
                      <Badge value={payment.status} />
                    </td>
                    <td>{payment.mode ?? '—'}</td>
                    <td>{payment.receipt ?? '—'}</td>
                    <td>{formatDate(payment.paidOn ?? payment.due)}</td>
                    <td className="money">{inr(payment.amount)}</td>
                    <td>
                      {allows(crm.user, 'payments.reconcile') && payment.status === 'Paid' ? (
                        <button type="button" className="btn ghost tiny" onClick={() => crm.refundPayment(payment.id)}>
                          Refund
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
