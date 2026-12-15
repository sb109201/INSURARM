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
    const seen = new Set<string>()
    for (const reminder of book.reminders) {
      if (reminder.status !== 'Open' || reminder.window !== 7 || seen.has(reminder.policyId)) continue
      const policy = book.policies.find((item) => item.id === reminder.policyId)
      if (!policy) continue
      seen.add(policy.id)
      const days = daysUntil(policy.end)
      items.push({
        id: `renew-${policy.id}`,
        title: `Renewal call · ${who.customer(policy.customerId)}`,
        detail: `${policy.number} · ${days === 0 ? 'expires today' : `${days} days left`}`,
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

  return [...emails, ...items].slice(0, 8)
}
