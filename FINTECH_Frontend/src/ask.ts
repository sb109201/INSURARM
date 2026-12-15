import { allows, canSee, roleLabel } from './access.ts'
import { TODAY, daysUntil, formatDate, inr, inrCompact } from './format.ts'
import { names } from './names.ts'
import { claimOpen, metrics } from './rules.ts'
import type { Data, User } from './types.ts'

const VIEWS = [
  'leads',
  'customers',
  'quotes',
  'proposals',
  'policies',
  'premiums',
  'claims',
  'renewals',
  'tickets',
  'team',
] as const

export function ask(question: string, user: User, book: Data) {
  const text = question.trim()
  if (text.length < 2) return 'Ask about a customer, a policy number, a claim, or how this desk works.'
  const q = text.toLowerCase()
  const who = names(book)

  const byId = findRecord(q, book, who)
  if (byId) return byId

  if (mentions(q, ['what can i', 'my role', 'permission', 'which screen', 'what screen', 'access'])) {
    return roleAnswer(user)
  }
  if (mentions(q, ['how', 'issue']) && mentions(q, ['policy', 'issue', 'issuance', 'cover'])) {
    return issueAnswer(book)
  }
  if (mentions(q, ['commission']) && !mentions(q, ['premium collected'])) {
    return commissionAnswer(user, book, who)
  }
  if (mentions(q, ['overdue', 'outstanding', 'premium', 'payment', 'refund'])) {
    return premiumAnswer(user, book, who)
  }
  if (mentions(q, ['renew'])) {
    return renewalAnswer(user, book, who)
  }
  if (mentions(q, ['claim'])) {
    return claimAnswer(user, book, who)
  }
  if (mentions(q, ['ticket', 'complaint', 'service request'])) {
    return ticketAnswer(user, book, who)
  }
  if (mentions(q, ['proposal', 'underwrit', 'quotation', 'quote'])) {
    return proposalAnswer(user, book, who)
  }
  if (mentions(q, ['lead', 'follow', 'pipeline', 'uncontact'])) {
    return leadAnswer(user, book, who)
  }
  if (mentions(q, ['kyc', 'pan', 'consent', 'aadhaar'])) {
    return kycAnswer(user, book)
  }
  if (mentions(q, ['dashboard', 'summary', 'overview', 'how many', 'book'])) {
    return summaryAnswer(user, book)
  }

  const found = searchBook(q, book, who)
  if (found) return found
  return `I don't see that on this desk. ${roleLabel(user)} only gets an answer from records this role can open. Try a name, a policy number such as NV/HOM/2026/0136, or “what's overdue?”.`
}

export function suggestionsFor(user: User) {
  const items = ['What can I see?']
  if (canSee('claims', user)) items.push('Open claims')
  if (canSee('premiums', user)) items.push('What’s overdue?')
  if (canSee('renewals', user)) items.push('Renewals this week')
  if (canSee('leads', user)) items.push('Follow-ups due')
  if (canSee('proposals', user)) items.push('Proposals waiting')
  if (canSee('tickets', user)) items.push('Open tickets')
  if (allows(user, 'commissions.view') || allows(user, 'commissions.manage')) items.push('Commission')
  if (allows(user, 'policies.issue_record') || allows(user, 'users.manage')) items.push('How is a policy issued?')
  return items.slice(0, 4)
}

function mentions(q: string, words: string[]) {
  return words.some((word) => q.includes(word))
}

function hidden(user: User, label: string) {
  return `That sits outside this desk. ${roleLabel(user)} does not open ${label} from here.`
}

function roleAnswer(user: User) {
  const screens = VIEWS.filter((view) => canSee(view, user))
  const labels: Record<(typeof VIEWS)[number], string> = {
    leads: 'Leads',
    customers: 'Customers',
    quotes: 'Quotations',
    proposals: 'Proposals',
    policies: 'Policies',
    premiums: 'Premiums',
    claims: 'Claims',
    renewals: 'Renewals',
    tickets: 'Tickets',
    team: 'Team',
  }
  return `${roleLabel(user)} opens Dashboard, plus ${screens.map((view) => labels[view]).join(', ') || 'nothing else'}. Records stay limited to this role. A quotation is not a policy, and customer premium is not agency commission.`
}

function summaryAnswer(user: User, book: Data) {
  const stats = metrics(book)
  const lines = [
    `${stats.customers} customers and ${stats.activePolicies} active policies are on this desk.`,
    `In-force premium is ${inrCompact(stats.premiumInForce)}. Premium received is ${inrCompact(stats.collected)}, with ${inrCompact(stats.outstanding)} still due.`,
  ]
  if (canSee('claims', user)) lines.push(`${stats.openClaims} claims are open, with a reserve of ${inrCompact(stats.reserve)}.`)
  if (canSee('leads', user)) lines.push(`${stats.followUps.length} follow-ups are due.`)
  if (canSee('renewals', user)) lines.push(`${stats.windows[7]} policies are inside 7 days.`)
  if (stats.ready.length && (allows(user, 'policies.issue_record') || allows(user, 'users.manage'))) {
    lines.push(`${stats.ready.length} quotation is ready to record as a policy.`)
  }
  return lines.join(' ')
}

function issueAnswer(book: Data) {
  const ready = metrics(book).ready
  const readyLine = ready.length
    ? ` Ready now: ${ready
        .map((quote) => {
          const person = quote.customerId
            ? names(book).customer(quote.customerId)
            : book.leads.find((lead) => lead.id === quote.leadId)?.name
          return person ?? 'a prospect'
        })
        .join(', ')}.`
    : ' Nothing on this desk is ready to record.'
  return `A policy is recorded only when the quotation is accepted, the person is a customer, KYC is verified, consent is on file, the premium is received, and the proposal is approved. Policy operations records the insurer’s decision. They do not decide the risk.${readyLine}`
}

function premiumAnswer(user: User, book: Data, who: ReturnType<typeof names>) {
  if (!canSee('premiums', user)) return hidden(user, 'premiums')
  const overdue = book.payments.filter((payment) => payment.status === 'Overdue')
  const due = book.payments.filter((payment) => payment.status === 'Due')
  const paid = book.payments.filter((payment) => payment.status === 'Paid').reduce((sum, payment) => sum + payment.amount, 0)
  const lines = [`Premium collected on this desk is ${inr(paid)}. That is the customer’s money, not commission.`]
  if (overdue.length === 0 && due.length === 0) lines.push('Nothing is waiting for payment.')
  else {
    lines.push(
      [...overdue, ...due]
        .slice(0, 5)
        .map((payment) => `${who.customer(payment.customerId)} · ${payment.status.toLowerCase()} · ${inr(payment.amount)}`)
        .join('. ') + '.',
    )
  }
  return lines.join(' ')
}

function commissionAnswer(user: User, book: Data, who: ReturnType<typeof names>) {
  if (!allows(user, 'commissions.view') && !allows(user, 'commissions.manage')) return hidden(user, 'commission')
  const payable = book.commissions.filter((line) => line.status === 'Accrued' || line.status === 'Payable')
  const paid = book.commissions.filter((line) => line.status === 'Paid').reduce((sum, line) => sum + line.amount, 0)
  const open = payable.reduce((sum, line) => sum + line.amount, 0)
  const sample = payable
    .slice(0, 4)
    .map((line) => {
      const policy = who.policy(line.policyId)
      return `${who.agent(line.agentId)} · ${policy?.number ?? 'policy'} · ${line.status.toLowerCase()} · ${inr(line.amount)}`
    })
    .join('. ')
  return `Commission still to pay is ${inr(open)}. ${inr(paid)} has already been paid to agents. Commission is the agency’s revenue. It is not the customer premium. ${sample}`
}

function renewalAnswer(user: User, book: Data, who: ReturnType<typeof names>) {
  if (!canSee('renewals', user) && !canSee('policies', user)) return hidden(user, 'renewals')
  const soon = book.policies
    .filter((policy) => policy.status === 'Active' && daysUntil(policy.end) >= 0 && daysUntil(policy.end) <= 30)
    .sort((a, b) => a.end.localeCompare(b.end))
  if (soon.length === 0) return 'No active policy on this desk expires in the next 30 days.'
  return soon
    .slice(0, 5)
    .map((policy) => {
      const days = daysUntil(policy.end)
      return `${who.customer(policy.customerId)} · ${policy.number} · ${policy.line} · ${days === 0 ? 'expires today' : `${days} days`} · ${inr(policy.premium)}`
    })
    .join('. ')
}

function claimAnswer(user: User, book: Data, who: ReturnType<typeof names>) {
  if (!canSee('claims', user)) return hidden(user, 'claims')
  const open = book.claims.filter((claim) => claimOpen(claim.status))
  if (open.length === 0) return 'No claim is open on this desk.'
  return open
    .slice(0, 5)
    .map((claim) => `${claim.number} · ${who.customer(claim.customerId)} · ${claim.status} · ${claim.peril} · ${inr(claim.amount)}`)
    .join('. ')
}

function ticketAnswer(user: User, book: Data, who: ReturnType<typeof names>) {
  if (!canSee('tickets', user)) return hidden(user, 'tickets')
  const open = book.tickets.filter((ticket) => ticket.status !== 'Resolved')
  if (open.length === 0) return 'No service ticket is open.'
  return open
    .map((ticket) => `${ticket.number} · ${who.customer(ticket.customerId)} · ${ticket.status} · ${ticket.subject}`)
    .join('. ')
}

function proposalAnswer(user: User, book: Data, who: ReturnType<typeof names>) {
  if (!canSee('proposals', user) && !canSee('quotes', user)) return hidden(user, 'proposals')
  const waiting = book.proposals.filter((proposal) => proposal.status !== 'Policy issued' && proposal.status !== 'Rejected')
  if (waiting.length === 0) return 'No proposal is waiting. A sent quotation is not a proposal, and a proposal is not a policy.'
  return waiting
    .map((proposal) => {
      const person =
        (proposal.customerId ? who.customer(proposal.customerId) : '') ||
        book.leads.find((lead) => lead.id === proposal.leadId)?.name ||
        'Prospect'
      return `${person} · ${proposal.status}`
    })
    .join('. ')
}

function leadAnswer(user: User, book: Data, who: ReturnType<typeof names>) {
  if (!canSee('leads', user)) return hidden(user, 'leads')
  const due = book.leads.filter(
    (lead) => lead.followUp && lead.followUp <= TODAY && lead.status !== 'Converted' && lead.status !== 'Lost',
  )
  const fresh = book.leads.filter((lead) => lead.status === 'New')
  const lines = []
  if (due.length) {
    lines.push(
      `Follow-ups due: ${due.map((lead) => `${lead.name} · ${lead.line} · ${who.agent(lead.agentId)}`).join('. ')}.`,
    )
  } else lines.push('No follow-up is due.')
  if (fresh.length) lines.push(`Not contacted yet: ${fresh.map((lead) => lead.name).join(', ')}.`)
  return lines.join(' ')
}

function kycAnswer(user: User, book: Data) {
  if (!canSee('customers', user)) return hidden(user, 'customers')
  const pending = book.customers.filter((customer) => customer.kyc !== 'Verified')
  const showPan = allows(user, 'customers.edit')
  if (pending.length === 0) return 'Every customer on this desk has verified KYC. Aadhaar is not collected. PAN is stored masked.'
  return pending
    .map((customer) => {
      const pan = showPan ? customer.maskedPan ?? 'PAN not on file' : customer.maskedPan ? 'PAN on file' : 'PAN not on file'
      return `${customer.name} · KYC ${customer.kyc.toLowerCase()} · ${pan} · consent ${customer.consent.accepted ? 'on file' : 'missing'}`
    })
    .join('. ')
}

function findRecord(q: string, book: Data, who: ReturnType<typeof names>) {
  const policy = book.policies.find((item) => q.includes(item.number.toLowerCase()))
  if (policy) {
    const days = daysUntil(policy.end)
    return `${policy.number} is ${policy.status.toLowerCase()} ${policy.line.toLowerCase()} cover for ${who.customer(policy.customerId)}. Premium ${inr(policy.premium)}. Term ${formatDate(policy.start)} to ${formatDate(policy.end)}${policy.status === 'Active' ? ` · ${days} days left` : ''}. Advisor ${who.agent(policy.agentId)}.`
  }
  const claim = book.claims.find((item) => q.includes(item.number.toLowerCase()))
  if (claim) {
    return `${claim.number} for ${who.customer(claim.customerId)} is ${claim.status.toLowerCase()}. ${claim.peril}. Estimate ${inr(claim.amount)}${claim.settlement ? `. Settlement ${inr(claim.settlement)}` : ''}.`
  }
  const ticket = book.tickets.find((item) => q.includes(item.number.toLowerCase()))
  if (ticket) {
    return `${ticket.number} for ${who.customer(ticket.customerId)} is ${ticket.status.toLowerCase()}. ${ticket.subject}. Assigned to ${ticket.department}.`
  }
  const people = [...book.customers.map((item) => item.name), ...book.leads.map((item) => item.name)]
  const hit = people
    .filter((name) => name.length > 3 && q.includes(name.toLowerCase()))
    .sort((a, b) => b.length - a.length)[0]
  if (!hit) return null
  return dossier(hit, book, who)
}

function dossier(name: string, book: Data, who: ReturnType<typeof names>) {
  const customer = book.customers.find((item) => item.name.toLowerCase() === name.toLowerCase())
  const lead = book.leads.find((item) => item.name.toLowerCase() === name.toLowerCase())
  const parts: string[] = []
  if (customer) {
    const policies = book.policies.filter((policy) => policy.customerId === customer.id)
    const claims = book.claims.filter((claim) => claim.customerId === customer.id)
    parts.push(
      `${customer.name} is a ${customer.segment.toLowerCase()} customer in ${customer.city}, advised by ${who.agent(customer.agentId)}. KYC is ${customer.kyc.toLowerCase()}. Consent is ${customer.consent.accepted ? 'on file' : 'missing'}.`,
    )
    parts.push(
      policies.length
        ? `Policies: ${policies.map((policy) => `${policy.number} · ${policy.status.toLowerCase()} · ${policy.line} · ${inr(policy.premium)}`).join('; ')}.`
        : 'No policy is on file.',
    )
    if (claims.length) {
      parts.push(`Claims: ${claims.map((claim) => `${claim.number} · ${claim.status.toLowerCase()}`).join('; ')}.`)
    }
  }
  if (lead && lead.status !== 'Converted') {
    parts.push(
      `${lead.name} is a ${lead.status.toLowerCase()} ${lead.line.toLowerCase()} lead from ${lead.source}. ${lead.requirement}. Follow-up ${lead.followUp ? formatDate(lead.followUp) : 'not set'}. Advisor ${who.agent(lead.agentId)}.`,
    )
  }
  return parts.join(' ') || null
}

function searchBook(q: string, book: Data, who: ReturnType<typeof names>) {
  const words = q.split(/\s+/).filter((word) => word.length > 3)
  if (words.length === 0) return null
  const customers = book.customers.filter((customer) => words.some((word) => customer.name.toLowerCase().includes(word) || customer.city.toLowerCase().includes(word)))
  if (customers.length === 1) return dossier(customers[0].name, book, who)
  if (customers.length > 1) return `I found ${customers.map((customer) => customer.name).join(', ')}. Ask for one name.`
  const leads = book.leads.filter((lead) => words.some((word) => lead.name.toLowerCase().includes(word)))
  if (leads.length === 1) return dossier(leads[0].name, book, who)
  return null
}
