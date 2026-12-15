import { useState } from 'react'
import { allows } from '../access.ts'
import { formatDate, inr, matches } from '../format.ts'
import { names } from '../names.ts'
import { nextProposalStatuses } from '../rules.ts'
import { useCrm } from '../store.tsx'
import type { ProposalStatus } from '../types.ts'
import { PROPOSAL_STATUSES } from '../types.ts'
import { Badge, Empty, StagePages, firstStage } from '../ui.tsx'

const PROPOSAL_PAGES = PROPOSAL_STATUSES.map((id) => ({
  id,
  label: id === 'Insurer review' ? 'Approval pending' : id,
}))

export function Proposals() {
  const crm = useCrm()
  const who = names(crm.data)
  const canMove = allows(crm.user, 'proposals.manage')
  const [note, setNote] = useState('')
  const count = (id: ProposalStatus) => crm.book.proposals.filter((proposal) => proposal.status === id).length
  const [status, setStatus] = useState<ProposalStatus>(() => firstStage(PROPOSAL_PAGES, count))
  const page = PROPOSAL_PAGES.find((item) => item.id === status)?.label ?? status
  const rows = crm.book.proposals.filter((proposal) => proposal.status === status).filter((proposal) => {
    const quote = crm.data.quotations.find((item) => item.id === proposal.quotationId)
    const person =
      (proposal.customerId ? who.customer(proposal.customerId) : '') ||
      crm.data.leads.find((lead) => lead.id === proposal.leadId)?.name ||
      ''
    return matches(crm.query, [person, proposal.status, proposal.note, quote?.line ?? ''])
  })

  return (
    <div className="stack">
      <StagePages label="Proposal stage" stages={PROPOSAL_PAGES} value={status} onChange={setStatus} count={count} />
      {rows.length === 0 ? (
        <Empty title={`Nothing on ${page}`}>This page only shows that stage.</Empty>
      ) : (
      <div className="table-wrap panel">
        <table>
          <thead>
            <tr>
              <th>For</th>
              <th>Cover</th>
              <th>Status</th>
              <th>Updated</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((proposal) => {
              const quote = crm.data.quotations.find((item) => item.id === proposal.quotationId)
              const person =
                (proposal.customerId ? who.customer(proposal.customerId) : '') ||
                crm.data.leads.find((lead) => lead.id === proposal.leadId)?.name ||
                'Prospect'
              const next = nextProposalStatuses(proposal.status)
              return (
                <tr key={proposal.id}>
                  <td>
                    <strong>{person}</strong>
                    <small>{proposal.note}</small>
                  </td>
                  <td>
                    {quote ? (
                      <>
                        {quote.line} · {inr(quote.premium)}
                        <small>{who.insurer(quote.insurerId)}</small>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <Badge value={proposal.status} />
                  </td>
                  <td>{formatDate(proposal.updated)}</td>
                  <td className="actions-cell">
                    {canMove && next.length > 0 ? (
                      next.map((nextStatus) => (
                        <button
                          key={nextStatus}
                          type="button"
                          className={nextStatus === 'Rejected' ? 'btn danger tiny' : 'btn tiny'}
                          onClick={() => crm.setProposalStatus(proposal.id, nextStatus, note)}
                        >
                          {PROPOSAL_PAGES.find((item) => item.id === nextStatus)?.label ?? nextStatus}
                        </button>
                      ))
                    ) : null}
                    {canMove && proposal.status === 'Approved' ? (
                      <button type="button" className="btn primary tiny" onClick={() => crm.setView('policies')}>
                        Record policy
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
      {canMove ? (
        <label className="field">
          <span>Note for the next step</span>
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="What the insurer asked for" />
        </label>
      ) : (
        <p className="quiet">You can see the proposal. Policy operations moves the status.</p>
      )}
    </div>
  )
}
