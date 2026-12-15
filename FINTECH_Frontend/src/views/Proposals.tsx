import { useState } from 'react'
import { allows, deskKind } from '../access.ts'
import { formatDate, inr, matches } from '../format.ts'
import { names } from '../names.ts'
import { nextProposalStatuses } from '../rules.ts'
import { useCrm } from '../store.tsx'
import type { ProposalStatus } from '../types.ts'
import { PROPOSAL_STATUSES } from '../types.ts'
import { Badge, Empty, StagePages, firstStage } from '../ui.tsx'
import { AgentDeals } from './Quotes.tsx'

type ProposalPage = 'check' | 'papers' | 'insurer' | ProposalStatus
const PROPOSAL_PAGES: { id: ProposalPage; label: string }[] = [
  { id: 'check', label: 'To check' },
  { id: 'papers', label: 'Waiting on papers' },
  { id: 'insurer', label: 'With the insurer' },
  ...PROPOSAL_STATUSES.map((id) => ({
    id,
    label: id === 'Insurer review' ? 'Approval pending' : id,
  })),
]

function proposalPage(preset: string | null): ProposalPage | null {
  if (preset === 'proposals:check') return 'check'
  if (preset === 'proposals:papers') return 'papers'
  if (preset === 'proposals:insurer') return 'insurer'
  if (preset === 'proposals:approved') return 'Approved'
  return null
}

function onProposalPage(status: ProposalStatus, page: ProposalPage) {
  if (page === 'check') return status !== 'Policy issued' && status !== 'Rejected'
  if (page === 'papers') return status === 'Document check' || status === 'More information'
  if (page === 'insurer') return status === 'Submitted' || status === 'Insurer review'
  return status === page
}

export function Proposals() {
  const crm = useCrm()
  if (deskKind(crm.user) === 'agent') return <AgentDeals />
  return <ProposalBook />
}

function ProposalBook() {
  const crm = useCrm()
  const who = names(crm.data)
  const canMove = allows(crm.user, 'proposals.manage')
  const [note, setNote] = useState('')
  const count = (id: ProposalPage) => crm.book.proposals.filter((proposal) => onProposalPage(proposal.status, id)).length
  const [status, setStatus] = useState<ProposalPage>(
    proposalPage(crm.preset) ??
      firstStage(
        PROPOSAL_PAGES.filter((item) => item.id !== 'check' && item.id !== 'papers' && item.id !== 'insurer'),
        count,
      ),
  )
  const page = PROPOSAL_PAGES.find((item) => item.id === status)?.label ?? status
  const rows = crm.book.proposals.filter((proposal) => onProposalPage(proposal.status, status)).filter((proposal) => {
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
                    {!canMove && proposal.status === 'Rejected' ? (
                      <button
                        type="button"
                        className="btn tiny"
                        onClick={() => crm.openModal({ type: 'quote', leadId: proposal.leadId, customerId: proposal.customerId })}
                      >
                        Offer another plan
                      </button>
                    ) : null}
                    {!canMove && proposal.status === 'More information' ? (
                      <button
                        type="button"
                        className="btn tiny"
                        onClick={() => crm.setProposalStatus(proposal.id, 'Document check', 'Agent added the missing details.')}
                      >
                        Send to admin
                      </button>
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
        <p className="quiet">If the insurer rejects a proposal, you are told here and can offer another plan.</p>
      )}
    </div>
  )
}
