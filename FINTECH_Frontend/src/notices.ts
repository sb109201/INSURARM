import { allows, canSee } from './access.ts'
import { TODAY, daysUntil, inr, pct } from './format.ts'
import { names } from './names.ts'
import { teamBoard } from './teams.ts'
import type { Data, Focus, User, View } from './types.ts'

export type Notice = {
  id: string
  title: string
  detail: string
  view: View
  focus?: Focus
}

export function buildNotices(user: User, book: Data): Notice[] {
  const who = names(book)
  const items: Notice[] = []
  const accepted: Notice[] = []

  if (allows(user, 'claims.review')) {
    for (const customer of book.customers) {
      if (customer.kyc !== 'Submitted') continue
      accepted.push({
        id: `kyc-in-${customer.id}`,
        title: `KYC to check · ${customer.name}`,
        detail: customer.govId ? `${customer.govId.kind} · ${customer.govId.fileName}` : 'Form submitted',
        view: 'desk',
        focus: { type: 'customer', id: customer.id },
      })
    }
    for (const lead of book.leads) {
      if (lead.kyc !== 'Submitted') continue
      accepted.push({
        id: `kyc-in-${lead.id}`,
        title: `KYC to check · ${lead.name}`,
        detail: lead.govId ? `${lead.govId.kind} · ${lead.govId.fileName}` : 'Form submitted',
        view: 'desk',
        focus: { type: 'lead', id: lead.id },
      })
    }
  }

  if (user.agentId && allows(user, 'proposals.submit')) {
    for (const quote of book.quotations) {
      if (quote.status !== 'Accepted' || quote.agentId !== user.agentId) continue
      if (book.proposals.some((proposal) => proposal.quotationId === quote.id)) continue
      const person =
        (quote.customerId ? who.customer(quote.customerId) : '') ||
        book.leads.find((lead) => lead.id === quote.leadId)?.name ||
        'Customer'
      accepted.push({
        id: `accept-${quote.id}`,
        title: `${person} accepted a quote`,
        detail: `${quote.line} · ${inr(quote.premium)}. Upload documents and submit the proposal.`,
        view: 'quotes',
      })
    }
    for (const proposal of book.proposals) {
      if (proposal.status !== 'Rejected') continue
      const quote = book.quotations.find((item) => item.id === proposal.quotationId)
      if (!quote || quote.agentId !== user.agentId) continue
      const person =
        (proposal.customerId ? who.customer(proposal.customerId) : '') ||
        book.leads.find((lead) => lead.id === proposal.leadId)?.name ||
        'Customer'
      accepted.push({
        id: `reject-${proposal.id}`,
        title: `Insurer rejected ${person}`,
        detail: `${quote.line} · ${inr(quote.premium)}. Offer another plan.`,
        view: 'quotes',
      })
    }
    for (const claim of book.claims) {
      const policy = book.policies.find((item) => item.id === claim.policyId)
      if (!policy || policy.agentId !== user.agentId) continue
      accepted.push({
        id: `claim-status-${claim.id}-${claim.status}`,
        title: `${claim.number} · ${claim.status}`,
        detail: `${who.customer(claim.customerId)} · ${claim.peril}`,
        view: 'claims',
        focus: { type: 'claim', id: claim.id },
      })
    }
    for (const customer of book.customers) {
      if (customer.agentId !== user.agentId) continue
      if (customer.kyc !== 'Rejected' && customer.kyc !== 'On hold') continue
      accepted.push({
        id: `kyc-${customer.id}-${customer.kyc}`,
        title: `${customer.name} KYC ${customer.kyc === 'On hold' ? 'on hold' : 'rejected'}`,
        detail: customer.kycReason || 'A new form was sent on WhatsApp.',
        view: 'customers',
        focus: { type: 'customer', id: customer.id },
      })
    }
    for (const lead of book.leads) {
      if (lead.agentId !== user.agentId || !lead.kyc) continue
      if (lead.kyc !== 'Rejected' && lead.kyc !== 'On hold') continue
      accepted.push({
        id: `kyc-${lead.id}-${lead.kyc}`,
        title: `${lead.name} KYC ${lead.kyc === 'On hold' ? 'on hold' : 'rejected'}`,
        detail: lead.kycReason || 'A new form was sent on WhatsApp.',
        view: 'leads',
        focus: { type: 'lead', id: lead.id },
      })
    }
  }

  if (canSee('premiums', user)) {
    for (const payment of book.payments) {
      if (payment.status !== 'Overdue') continue
      items.push({
        id: `pay-${payment.id}`,
        title: `Premium overdue · ${who.customer(payment.customerId)}`,
        detail: inr(payment.amount),
        view: 'premiums',
        focus: { type: 'customer', id: payment.customerId },
      })
    }
  }

  if (canSee('leads', user)) {
    for (const lead of book.leads) {
      if (!lead.followUp || lead.followUp > TODAY || lead.status === 'Converted' || lead.status === 'Lost') continue
      items.push({
        id: `lead-${lead.id}`,
        title: `Follow up ${lead.name}`,
        detail: lead.followUp === TODAY ? `Due today · ${lead.line}` : `Overdue · ${lead.line}`,
        view: 'leads',
        focus: { type: 'lead', id: lead.id },
      })
    }
  }

  if (canSee('renewals', user)) {
    const agent = allows(user, 'leads.view_own')
    const seen = new Set<string>()
    for (const policy of book.policies) {
      if (policy.status !== 'Active' || seen.has(policy.id)) continue
      const days = daysUntil(policy.end)
      if (days < 0 || days > 30) continue
      if (!book.reminders.some((reminder) => reminder.policyId === policy.id && reminder.status === 'Open')) continue
      seen.add(policy.id)
      const name = who.customer(policy.customerId)
      const left = days === 0 ? 'expires today' : `${days} days left`
      if (!agent && days > 7) continue
      if (!agent) {
        items.push({
          id: `renew-${policy.id}`,
          title: `At risk · ${name}`,
          detail: `${policy.number} · ${left}`,
          view: 'renewals',
          focus: { type: 'policy', id: policy.id },
        })
        continue
      }
      const stage = days <= 7 ? 'risk' : days <= 15 ? 'quote' : 'task'
      items.push({
        id: `renew-${policy.id}`,
        title: stage === 'task' ? `Renewal task · ${name}` : stage === 'quote' ? `Renewal quote · ${name}` : `Customer reminder · ${name}`,
        detail:
          stage === 'task'
            ? `Created 30 days before expiry · ${left}`
            : stage === 'quote'
              ? `Call and share the renewal quote · ${left}`
              : `${policy.number} · ${left}`,
        view: 'renewals',
        focus: { type: 'policy', id: policy.id },
      })
    }
  }

  if (allows(user, 'claims.review')) {
    for (const claim of book.claims) {
      if (claim.status !== 'Initiated' && claim.status !== 'Documents pending' && claim.status !== 'Approved') continue
      items.push({
        id: `claim-${claim.id}`,
        title: `${claim.number} · ${who.customer(claim.customerId)}`,
        detail: `${claim.status} · ${claim.peril}`,
        view: 'claims',
        focus: { type: 'claim', id: claim.id },
      })
    }
  }

  if (canSee('tickets', user)) {
    for (const ticket of book.tickets) {
      if (ticket.status === 'Resolved') continue
      items.push({
        id: `ticket-${ticket.id}`,
        title: `${ticket.number} · ${who.customer(ticket.customerId)}`,
        detail: ticket.subject,
        view: 'tickets',
      })
    }
  }

  if (allows(user, 'proposals.manage')) {
    for (const proposal of book.proposals) {
      if (proposal.status === 'Policy issued' || proposal.status === 'Rejected' || proposal.status === 'Insurer review') continue
      const person =
        (proposal.customerId ? who.customer(proposal.customerId) : '') ||
        book.leads.find((lead) => lead.id === proposal.leadId)?.name ||
        'Prospect'
      items.push({
        id: `proposal-${proposal.id}`,
        title: `Proposal · ${person}`,
        detail: proposal.status,
        view: 'proposals',
      })
    }
  }

  const emails: Notice[] = []
  if (allows(user, 'leads.view_team') || allows(user, 'users.manage')) {
    for (const team of teamBoard(book)) {
      if (!team.below) continue
      emails.push({
        id: `email-${team.region}`,
        title: `Email · ${team.region} team below 75%`,
        detail: `To the sales manager · ${pct(team.rate)} of target`,
        view: 'team',
      })
    }
  }

  return [...accepted, ...emails, ...items].slice(0, 8)
}
