import { useState } from 'react'
import { formatDate, inr, matches } from '../format.ts'
import { names } from '../names.ts'
import { claimOpen } from '../rules.ts'
import { useCrm } from '../store.tsx'
import type { ClaimStatus } from '../types.ts'
import { CLAIM_STATUSES } from '../types.ts'
import { Badge, Empty, StagePages, firstStage } from '../ui.tsx'

type ClaimPage = 'Open' | ClaimStatus
const CLAIM_PAGES: { id: ClaimPage; label: string }[] = [
  { id: 'Open', label: 'Open' },
  ...CLAIM_STATUSES.map((id) => ({
    id,
    label: id === 'Under review' ? 'Approval pending' : id,
  })),
]

export function Claims() {
  const crm = useCrm()
  const who = names(crm.data)
  const count = (id: ClaimPage) =>
    id === 'Open'
      ? crm.book.claims.filter((claim) => claimOpen(claim.status)).length
      : crm.book.claims.filter((claim) => claim.status === id).length
  const [status, setStatus] = useState<ClaimPage>(
    crm.preset === 'claims:open' ? 'Open' : firstStage(CLAIM_PAGES.filter((item) => item.id !== 'Open'), count),
  )
  const page = CLAIM_PAGES.find((item) => item.id === status)?.label ?? status
  const rows = crm.book.claims
    .filter((claim) => (status === 'Open' ? claimOpen(claim.status) : claim.status === status))
    .filter((claim) => matches(crm.query, [claim.number, claim.peril, claim.status, who.customer(claim.customerId)]))

  return (
    <div className="stack">
      <StagePages label="Claim stage" stages={CLAIM_PAGES} value={status} onChange={setStatus} count={count} />
      {rows.length === 0 ? (
        <Empty title={`Nothing on ${page}`}>This page only shows that stage.</Empty>
      ) : (
    <div className="table-wrap panel">
      <table>
        <thead>
          <tr>
            <th>Claim</th>
            <th>Customer</th>
            <th>Policy</th>
            <th>Loss</th>
            <th>Handler</th>
            <th>Filed</th>
            <th>Status</th>
            <th className="money">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((claim) => (
            <tr key={claim.id} onClick={() => crm.openFocus({ type: 'claim', id: claim.id })}>
              <td>
                <strong>{claim.number}</strong>
              </td>
              <td>{who.customer(claim.customerId)}</td>
              <td>{who.policy(claim.policyId)?.number ?? '—'}</td>
              <td>{claim.peril}</td>
              <td>{who.user(claim.handlerId)}</td>
              <td>{formatDate(claim.filed)}</td>
              <td>
                <Badge value={claim.status} />
              </td>
              <td className="money">{inr(claim.settlement ?? claim.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
      )}
    </div>
  )
}
