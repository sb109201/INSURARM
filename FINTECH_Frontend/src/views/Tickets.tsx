import { useState } from 'react'
import { formatDate, matches } from '../format.ts'
import { names } from '../names.ts'
import { useCrm } from '../store.tsx'
import type { TicketStatus } from '../types.ts'
import { TICKET_STATUSES } from '../types.ts'
import { Empty, StagePages, TaskProgress, firstStage } from '../ui.tsx'

type TicketPage = 'Open' | TicketStatus
const TICKET_PAGES: { id: TicketPage; label: string }[] = [
  { id: 'Open', label: 'Open' },
  ...TICKET_STATUSES.map((id) => ({ id, label: id })),
]

export function Tickets() {
  const crm = useCrm()
  const who = names(crm.data)
  const [note, setNote] = useState('')
  const count = (id: TicketPage) =>
    id === 'Open'
      ? crm.book.tickets.filter((ticket) => ticket.status !== 'Resolved').length
      : crm.book.tickets.filter((ticket) => ticket.status === id).length
  const [status, setStatus] = useState<TicketPage>(crm.preset === 'tickets:open' ? 'Open' : firstStage(TICKET_PAGES, count))
  const rows = crm.book.tickets
    .filter((ticket) => (status === 'Open' ? ticket.status !== 'Resolved' : ticket.status === status))
    .filter((ticket) =>
      matches(crm.query, [ticket.number, ticket.subject, ticket.kind, ticket.status, who.customer(ticket.customerId), ticket.department]),
    )

  return (
    <div className="stack">
      <StagePages label="Ticket stage" stages={TICKET_PAGES} value={status} onChange={setStatus} count={count} />
      {rows.length === 0 ? (
        <Empty title={`Nothing on ${status}`}>This page only shows that stage.</Empty>
      ) : (
      <div className="table-wrap panel">
        <table>
          <thead>
            <tr>
              <th>Ticket</th>
              <th>Customer</th>
              <th>Request</th>
              <th>Department</th>
              <th>Progress</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((ticket) => (
              <tr key={ticket.id}>
                <td>
                  <strong>{ticket.number}</strong>
                  <small>{formatDate(ticket.opened)}</small>
                </td>
                <td>
                  <button type="button" className="text-btn" onClick={() => crm.openFocus({ type: 'customer', id: ticket.customerId })}>
                    {who.customer(ticket.customerId)}
                  </button>
                </td>
                <td>
                  {ticket.subject}
                  <small>
                    {ticket.kind}
                    {ticket.note ? ` · ${ticket.note}` : ''}
                  </small>
                </td>
                <td>{ticket.department}</td>
                <td>
                  <TaskProgress steps={TICKET_STATUSES} current={ticket.status} />
                </td>
                <td className="actions-cell">
                  {nextTicketStatus(ticket.status) ? (
                    <button
                      type="button"
                      className="btn tiny"
                      onClick={() => crm.setTicketStatus(ticket.id, nextTicketStatus(ticket.status) as TicketStatus, note)}
                    >
                      {nextTicketStatus(ticket.status)}
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
      <label className="field">
        <span>Note for the customer update</span>
        <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="What you told the customer" />
      </label>
    </div>
  )
}

function nextTicketStatus(status: TicketStatus) {
  const index = TICKET_STATUSES.indexOf(status)
  if (index < 0 || index === TICKET_STATUSES.length - 1) return null
  return TICKET_STATUSES[index + 1]
}
