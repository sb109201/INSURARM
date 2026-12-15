import { allows } from './access.ts'
import {
  TODAY,
  addDays,
  addYears,
  daysUntil,
  lineCode,
  maskPan,
  normalizePhone,
  stamp,
  uid,
} from './format.ts'
import {
  CONSENT_PURPOSE,
  GOV_IDS,
  LINES,
  type GovId,
  type GovIdKind,
  type Activity,
  type ActivityKind,
  type Audit,
  type Claim,
  type ClaimStatus,
  type Commission,
  type CommissionStatus,
  type Customer,
  type Data,
  type DocFlag,
  type Focus,
  type Lead,
  type Line,
  type PayMode,
  type Payment,
  type Policy,
  type Proposal,
  type ProposalStatus,
  type Quotation,
  type QuoteStatus,
  type ReminderWindow,
  type Result,
  type Segment,
  type Source,
  type Ticket,
  type TicketKind,
  type TicketStatus,
  type Department,
  type User,
  type View,
} from './types.ts'

export const BLOCK = {
  accepted: 'Quotation is not accepted',
  customer: 'Convert the lead before issuance',
  kyc: 'KYC is not verified',
  consent: 'Consent is not on file',
  premium: 'Premium has not been received',
  issued: 'A policy is already issued for this quotation',
  proposal: 'The insurer has not accepted the proposal',
} as const

const RATES: Record<Line, number> = {
  Motor: 0.15,
  Health: 0.15,
  Life: 0.1,
  Home: 0.12,
  Commercial: 0.1,
}

const SOURCE_SCORE: Record<Source, number> = {
  Referral: 78,
  Agent: 70,
  'Walk-in': 62,
  Website: 54,
  Campaign: 42,
  Import: 36,
}

const CLAIM_NEXT: Record<ClaimStatus, ClaimStatus[]> = {
  Initiated: ['Documents pending', 'Rejected'],
  'Documents pending': ['Submitted to insurer', 'Rejected'],
  'Submitted to insurer': ['Under review', 'Documents pending'],
  'Under review': ['Approved', 'Rejected'],
  Approved: ['Settled'],
  Rejected: ['Closed'],
  Settled: ['Closed'],
  Closed: [],
}

const PROPOSAL_NEXT: Record<ProposalStatus, ProposalStatus[]> = {
  Submitted: ['Document check', 'Rejected'],
  'Document check': ['Insurer review', 'More information', 'Rejected'],
  'More information': ['Document check', 'Rejected'],
  'Insurer review': ['Approved', 'More information', 'Rejected'],
  Approved: [],
  Rejected: [],
  'Policy issued': [],
}

export function claimOpen(status: ClaimStatus) {
  return status !== 'Settled' && status !== 'Rejected' && status !== 'Closed'
}

export function nextProposalStatuses(status: ProposalStatus) {
  return PROPOSAL_NEXT[status]
}

export function rateFor(line: Line) {
  return RATES[line]
}

export function leadScore(lead: Lead) {
  let score = SOURCE_SCORE[lead.source]
  if (lead.email) score += 6
  if (lead.phone) score += 4
  if (lead.line === 'Commercial' || lead.line === 'Life') score += 8
  return Math.min(99, score)
}

export function scoreReasons(lead: Lead) {
  const reasons = [`${lead.source} source`]
  if (lead.line === 'Commercial' || lead.line === 'Life') reasons.push(`${lead.line.toLowerCase()} cover`)
  if (lead.email) reasons.push('email on file')
  if (lead.phone) reasons.push('phone on file')
  return reasons
}

export function defaultSegment(line: Line): Segment {
  if (line === 'Commercial') return 'SME'
  if (line === 'Life') return 'HNI'
  return 'Retail'
}

export function defaultClaimDocs(line: Line): DocFlag[] {
  const common: DocFlag[] = [
    { label: 'Claim form', received: false },
    { label: 'Identity of the insured', received: false },
  ]
  if (line === 'Motor') {
    return [
      ...common,
      { label: 'FIR or accident note', received: false },
      { label: 'Repair estimate', received: false },
      { label: 'Photos', received: false },
    ]
  }
  if (line === 'Health') {
    return [...common, { label: 'Discharge summary', received: false }, { label: 'Bills', received: false }]
  }
  if (line === 'Home' || line === 'Commercial') {
    return [
      ...common,
      { label: 'Survey request', received: false },
      { label: 'Photos', received: false },
      { label: 'Estimate', received: false },
    ]
  }
  return [...common, { label: 'Death or disability certificate', received: false }]
}

export function nextClaimStatuses(status: ClaimStatus) {
  return CLAIM_NEXT[status]
}

export function inForce(policy: Policy) {
  return policy.status === 'Active' || policy.status === 'Issued'
}

function ok(data: Data, message: string, extra?: { focus?: Focus; view?: View }): Result {
  return { ok: true, data, message, ...extra }
}

function fail(data: Data, message: string): Result {
  return { ok: false, data, message }
}

function pushAudit(data: Data, actorId: string, action: string, detail: string): Audit[] {
  return [{ id: uid('au'), at: stamp(), actorId, action, detail }, ...data.audits].slice(0, 80)
}

function pushActivity(
  data: Data,
  input: { kind: ActivityKind; body: string; entity: Activity['entity']; entityId: string; agentId: string },
): Activity[] {
  return [
    {
      id: uid('ac'),
      at: stamp(),
      kind: input.kind,
      body: input.body,
      entity: input.entity,
      entityId: input.entityId,
      agentId: input.agentId,
    },
    ...data.activities,
  ]
}

function phoneTaken(data: Data, phone: string, exceptLeadId?: string) {
  const leadHit = data.leads.some(
    (lead) => lead.phone === phone && lead.id !== exceptLeadId && lead.status !== 'Lost',
  )
  const customerHit = data.customers.some((customer) => customer.phone === phone)
  return leadHit || customerHit
}

export function issueBlockers(data: Data, quote: Quotation) {
  const reasons: string[] = []
  if (data.policies.some((policy) => policy.quotationId === quote.id && policy.status !== 'Cancelled')) {
    reasons.push(BLOCK.issued)
    return reasons
  }
  if (quote.status !== 'Accepted') reasons.push(BLOCK.accepted)
  const customer = quote.customerId ? data.customers.find((item) => item.id === quote.customerId) : undefined
  if (!customer) reasons.push(BLOCK.customer)
  else {
    if (customer.kyc !== 'Verified') reasons.push(BLOCK.kyc)
    if (!customer.consent.accepted) reasons.push(BLOCK.consent)
  }
  const paid = data.payments.some(
    (payment) => payment.quotationId === quote.id && payment.status === 'Paid' && payment.amount >= quote.premium,
  )
  if (!paid) reasons.push(BLOCK.premium)
  const proposal = data.proposals.find((item) => item.quotationId === quote.id)
  if (!proposal) reasons.push('Submit a proposal before the policy can be recorded')
  else if (proposal.status !== 'Approved' && proposal.status !== 'Policy issued') reasons.push(BLOCK.proposal)
  return reasons
}

export function normalize(data: Data): Data {
  const payments = data.payments.map((payment) =>
    payment.status === 'Due' && payment.due < TODAY ? { ...payment, status: 'Overdue' as const } : payment,
  )
  const reminders = [...data.reminders]
  for (const policy of data.policies) {
    if (policy.status !== 'Active') continue
    const days = daysUntil(policy.end)
    if (days < 0 || days > 30) continue
    const windows: ReminderWindow[] = [30]
    if (days <= 15) windows.push(15)
    if (days <= 7) windows.push(7)
    for (const window of windows) {
      if (reminders.some((reminder) => reminder.policyId === policy.id && reminder.window === window)) continue
      reminders.push({
        id: uid('rm'),
        policyId: policy.id,
        window,
        due: addDays(policy.end, -window),
        status: 'Open',
        assigneeId: policy.agentId,
      })
    }
  }
  return { ...data, payments, reminders }
}

function unionById<T extends { id: string }>(left: T[], right: T[]) {
  const map = new Map<string, T>()
  for (const item of left) map.set(item.id, item)
  for (const item of right) map.set(item.id, item)
  return [...map.values()]
}

function mergeBooks(left: Data, right: Data): Data {
  return {
    ...left,
    leads: unionById(left.leads, right.leads),
    customers: unionById(left.customers, right.customers),
    quotations: unionById(left.quotations, right.quotations),
    proposals: unionById(left.proposals, right.proposals),
    policies: unionById(left.policies, right.policies),
    payments: unionById(left.payments, right.payments),
    claims: unionById(left.claims, right.claims),
    commissions: unionById(left.commissions, right.commissions),
    activities: unionById(left.activities, right.activities),
    reminders: unionById(left.reminders, right.reminders),
    tickets: unionById(left.tickets, right.tickets),
    audits: unionById(left.audits, right.audits),
  }
}

function withoutOperations(data: Data, keep: Partial<Data> = {}): Data {
  return {
    ...data,
    leads: [],
    customers: [],
    quotations: [],
    proposals: [],
    policies: [],
    payments: [],
    claims: [],
    commissions: [],
    activities: [],
    reminders: [],
    tickets: [],
    audits: [],
    ...keep,
  }
}

function ownBook(data: Data, agentId: string): Data {
  const leads = data.leads.filter((lead) => lead.agentId === agentId)
  const customers = data.customers.filter((customer) => customer.agentId === agentId)
  const leadIds = new Set(leads.map((lead) => lead.id))
  const customerIds = new Set(customers.map((customer) => customer.id))
  const quotations = data.quotations.filter(
    (quote) =>
      quote.agentId === agentId ||
      (quote.leadId && leadIds.has(quote.leadId)) ||
      (quote.customerId && customerIds.has(quote.customerId)),
  )
  const policies = data.policies.filter((policy) => policy.agentId === agentId)
  const policyIds = new Set(policies.map((policy) => policy.id))
  const quoteIds = new Set(quotations.map((quote) => quote.id))
  return {
    ...data,
    leads,
    customers,
    quotations,
    policies,
    payments: data.payments.filter(
      (payment) =>
        customerIds.has(payment.customerId) ||
        (payment.policyId ? policyIds.has(payment.policyId) : false) ||
        (payment.quotationId ? quoteIds.has(payment.quotationId) : false),
    ),
    claims: data.claims.filter((claim) => policyIds.has(claim.policyId)),
    commissions: data.commissions.filter((commission) => commission.agentId === agentId),
    activities: data.activities.filter(
      (activity) =>
        activity.agentId === agentId ||
        (activity.entity === 'lead' && leadIds.has(activity.entityId)) ||
        (activity.entity === 'customer' && customerIds.has(activity.entityId)) ||
        (activity.entity === 'claim' && policyIds.has(data.claims.find((claim) => claim.id === activity.entityId)?.policyId ?? '')),
    ),
    reminders: data.reminders.filter((reminder) => policyIds.has(reminder.policyId)),
    proposals: data.proposals.filter((proposal) => quoteIds.has(proposal.quotationId)),
    tickets: [],
    audits: [],
  }
}

export function scopeBook(data: Data, user: User): Data {
  if (allows(user, 'users.manage') || allows(user, 'leads.view_team')) return data
  const slices: Data[] = []
  if (allows(user, 'leads.view_own')) slices.push(ownBook(data, user.agentId ?? ''))
  if (allows(user, 'proposals.manage')) {
    slices.push(withoutOperations(data, {
      customers: data.customers,
      quotations: data.quotations,
      proposals: data.proposals,
      policies: data.policies,
      payments: data.payments,
      activities: data.activities,
      audits: data.audits,
    }))
  }
  if (allows(user, 'claims.review')) {
    slices.push(withoutOperations(data, {
      customers: data.customers,
      policies: data.policies,
      claims: data.claims,
      activities: data.activities,
    }))
  }
  if (allows(user, 'payments.reconcile')) {
    slices.push(withoutOperations(data, {
      customers: data.customers,
      policies: data.policies,
      payments: data.payments,
      commissions: data.commissions,
    }))
  }
  if (allows(user, 'tickets.manage')) {
    slices.push(withoutOperations(data, {
      customers: data.customers,
      policies: data.policies,
      claims: data.claims,
      payments: data.payments,
      reminders: data.reminders,
      tickets: data.tickets,
      activities: data.activities,
    }))
  }
  if (slices.length === 0) return withoutOperations(data, { audits: data.audits })
  return slices.reduce(mergeBooks)
}

export function recordVisible(data: Data, user: User, focus: Focus) {
  const book = scopeBook(data, user)
  if (focus.type === 'lead') return book.leads.some((lead) => lead.id === focus.id)
  if (focus.type === 'customer') return book.customers.some((customer) => customer.id === focus.id)
  if (focus.type === 'policy') return book.policies.some((policy) => policy.id === focus.id)
  return book.claims.some((claim) => claim.id === focus.id)
}

function nextPolicyNumber(policies: Policy[], line: Line) {
  const seqs = policies.map((policy) => Number(policy.number.split('/').pop()))
  const seq = Math.max(140, ...seqs.filter((value) => !Number.isNaN(value))) + 1
  return `NV/${lineCode(line)}/${TODAY.slice(0, 4)}/${String(seq).padStart(4, '0')}`
}

function nextClaimNumber(claims: Claim[]) {
  const seqs = claims.map((claim) => Number(claim.number.replace(/\D/g, '')))
  const seq = Math.max(3200, ...seqs.filter((value) => !Number.isNaN(value))) + 1
  return `CLM-${seq}`
}

function makeCommission(policy: Policy): Commission {
  const rate = rateFor(policy.line)
  return {
    id: uid('com'),
    policyId: policy.id,
    agentId: policy.agentId,
    rate,
    amount: Math.round(policy.premium * rate),
    status: 'Accrued',
  }
}

export type LeadInput = {
  name: string
  phone: string
  email: string
  city: string
  line: Line
  source: Source
  requirement: string
  agentId: string
  followUp: string | null
}

export function applyCreateLead(data: Data, input: LeadInput, actorId: string): Result {
  const name = input.name.trim()
  const phone = normalizePhone(input.phone)
  const email = input.email.trim().toLowerCase()
  const city = input.city.trim()
  if (name.length < 2) return fail(data, 'Enter the prospect name')
  if (!phone) return fail(data, 'Enter a 10-digit Indian mobile number')
  if (!email.includes('@') || !email.includes('.')) return fail(data, 'Enter an email address')
  if (city.length < 2) return fail(data, 'Enter a city')
  if (!data.agents.some((agent) => agent.id === input.agentId && agent.active)) {
    return fail(data, 'Choose an active agent')
  }
  if (phoneTaken(data, phone)) return fail(data, 'A lead or customer with this phone already exists')
  const lead: Lead = {
    id: uid('ld'),
    name,
    phone,
    email,
    city,
    line: input.line,
    source: input.source,
    status: 'New',
    agentId: input.agentId,
    requirement: input.requirement.trim() || `${input.line} enquiry`,
    followUp: input.followUp || null,
    created: TODAY,
  }
  return ok(
    {
      ...data,
      leads: [lead, ...data.leads],
      activities: pushActivity(data, {
        kind: 'Note',
        body: `Lead registered from ${lead.source}.`,
        entity: 'lead',
        entityId: lead.id,
        agentId: lead.agentId,
      }),
      audits: pushAudit(data, actorId, 'Lead registered', lead.name),
    },
    `${lead.name} added to the pipeline`,
    { focus: { type: 'lead', id: lead.id }, view: 'leads' },
  )
}

export function applyImport(data: Data, text: string, agentId: string, actorId: string): Result {
  if (!data.agents.some((agent) => agent.id === agentId && agent.active)) return fail(data, 'Choose an active agent')
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const start = lines[0]?.toLowerCase().includes('name') ? 1 : 0
  let added = 0
  let skipped = 0
  let next = data
  for (const line of lines.slice(start)) {
    const [name = '', phoneRaw = '', email = '', city = '', lineName = ''] = line.split(',').map((part) => part.trim())
    const insurance = LINES.find((item) => item.toLowerCase() === lineName.toLowerCase())
    if (!insurance) {
      skipped += 1
      continue
    }
    const result = applyCreateLead(
      next,
      {
        name,
        phone: phoneRaw,
        email,
        city,
        line: insurance,
        source: 'Import',
        requirement: 'Imported lead',
        agentId,
        followUp: addDays(TODAY, 1),
      },
      actorId,
    )
    if (!result.ok) {
      skipped += 1
      continue
    }
    next = result.data
    added += 1
  }
  if (added === 0) return fail(data, skipped ? 'No rows imported. Check phone, email, city, and line.' : 'Paste at least one row')
  return ok(next, `Imported ${added} lead${added === 1 ? '' : 's'}. Skipped ${skipped}.`, { view: 'leads' })
}

export function applyAssign(data: Data, leadId: string, agentId: string, actorId: string): Result {
  const lead = data.leads.find((item) => item.id === leadId)
  const agent = data.agents.find((item) => item.id === agentId && item.active)
  if (!lead) return fail(data, 'Lead not found')
  if (lead.status === 'Converted' || lead.status === 'Lost') return fail(data, 'This lead is already closed')
  if (!agent) return fail(data, 'Choose an active agent')
  return ok(
    {
      ...data,
      leads: data.leads.map((item) => (item.id === leadId ? { ...item, agentId } : item)),
      quotations: data.quotations.map((quote) => (quote.leadId === leadId && !quote.customerId ? { ...quote, agentId } : quote)),
      audits: pushAudit(data, actorId, 'Lead assigned', `${lead.name} → ${agent.name}`),
    },
    `${lead.name} assigned to ${agent.name}`,
  )
}

export function applyContacted(data: Data, leadId: string): Result {
  const lead = data.leads.find((item) => item.id === leadId)
  if (!lead) return fail(data, 'Lead not found')
  if (lead.status !== 'New') return fail(data, 'This lead is already past first contact')
  return ok(
    {
      ...data,
      leads: data.leads.map((item) => (item.id === leadId ? { ...item, status: 'Contacted' } : item)),
      activities: pushActivity(data, {
        kind: 'Call',
        body: 'Marked as contacted.',
        entity: 'lead',
        entityId: leadId,
        agentId: lead.agentId,
      }),
    },
    `${lead.name} marked contacted`,
  )
}

export function applyFollowUp(data: Data, leadId: string, date: string): Result {
  const lead = data.leads.find((item) => item.id === leadId)
  if (!lead) return fail(data, 'Lead not found')
  if (lead.status === 'Converted' || lead.status === 'Lost') return fail(data, 'This lead is closed')
  if (!date) return fail(data, 'Choose a follow-up date')
  const status = lead.status === 'New' || lead.status === 'Contacted' || lead.status === 'Follow-up' ? 'Follow-up' : lead.status
  return ok(
    {
      ...data,
      leads: data.leads.map((item) => (item.id === leadId ? { ...item, status, followUp: date } : item)),
      activities: pushActivity(data, {
        kind: 'Follow-up',
        body: `Follow-up set for ${date}.`,
        entity: 'lead',
        entityId: leadId,
        agentId: lead.agentId,
      }),
    },
    `Follow-up set for ${lead.name}`,
  )
}

export function applyLost(data: Data, leadId: string, reason: string, actorId: string): Result {
  const lead = data.leads.find((item) => item.id === leadId)
  if (!lead) return fail(data, 'Lead not found')
  if (lead.status === 'Converted') return fail(data, 'A converted lead stays on the customer record')
  if (reason.trim().length < 3) return fail(data, 'Add a short reason')
  return ok(
    {
      ...data,
      leads: data.leads.map((item) =>
        item.id === leadId ? { ...item, status: 'Lost', lostReason: reason.trim() } : item,
      ),
      audits: pushAudit(data, actorId, 'Lead lost', `${lead.name}: ${reason.trim()}`),
    },
    `${lead.name} marked lost`,
  )
}

export function applyCreateQuote(
  data: Data,
  input: { leadId?: string; customerId?: string; productId: string; premium: number; sumInsured: number },
  actorId: string,
): Result {
  const product = data.products.find((item) => item.id === input.productId)
  if (!product) return fail(data, 'Choose a product')
  if (input.premium <= 0 || input.sumInsured <= 0) return fail(data, 'Premium and sum insured must be above zero')
  const lead = input.leadId ? data.leads.find((item) => item.id === input.leadId) : undefined
  const customer = input.customerId ? data.customers.find((item) => item.id === input.customerId) : undefined
  if (!lead && !customer) return fail(data, 'Choose a lead or a customer')
  if (lead && (lead.status === 'Lost' || lead.status === 'Converted') && !customer) {
    return fail(data, 'Quote the customer record for a converted lead')
  }
  const agentId = customer?.agentId ?? lead?.agentId
  if (!agentId) return fail(data, 'Choose a lead or a customer')
  const quote: Quotation = {
    id: uid('qu'),
    leadId: lead?.id,
    customerId: customer?.id,
    insurerId: product.insurerId,
    productId: product.id,
    line: product.line,
    premium: Math.round(input.premium),
    sumInsured: Math.round(input.sumInsured),
    status: 'Draft',
    validUntil: addDays(TODAY, 30),
    agentId,
    created: TODAY,
  }
  const leads = data.leads.map((item) => {
    if (!lead || item.id !== lead.id) return item
    if (item.status === 'New' || item.status === 'Contacted' || item.status === 'Follow-up') {
      return { ...item, status: 'Quoted' as const }
    }
    return item
  })
  const name = customer?.name ?? lead?.name ?? 'Prospect'
  return ok(
    {
      ...data,
      leads,
      quotations: [quote, ...data.quotations],
      activities: pushActivity(data, {
        kind: 'Note',
        body: `Draft quotation for ${product.name} at ${quote.premium}.`,
        entity: customer ? 'customer' : 'lead',
        entityId: customer?.id ?? lead?.id ?? quote.id,
        agentId,
      }),
      audits: pushAudit(data, actorId, 'Quotation drafted', `${name} · ${product.name}`),
    },
    `Draft saved for ${name}`,
  )
}

export function applyQuoteStatus(data: Data, quoteId: string, status: QuoteStatus, actorId: string): Result {
  const quote = data.quotations.find((item) => item.id === quoteId)
  if (!quote) return fail(data, 'Quotation not found')
  const allowed: Record<QuoteStatus, QuoteStatus[]> = {
    Draft: ['Sent', 'Declined'],
    Sent: ['Accepted', 'Declined', 'Expired'],
    Accepted: [],
    Declined: [],
    Expired: [],
  }
  if (!allowed[quote.status].includes(status)) {
    return fail(data, status === 'Accepted' ? 'Send the quotation before it can be accepted' : 'That status change is not available')
  }
  const name =
    data.customers.find((customer) => customer.id === quote.customerId)?.name ??
    data.leads.find((lead) => lead.id === quote.leadId)?.name ??
    'Prospect'
  return ok(
    {
      ...data,
      quotations: data.quotations.map((item) => (item.id === quoteId ? { ...item, status } : item)),
      audits: pushAudit(data, actorId, `Quotation ${status.toLowerCase()}`, name),
    },
    `${name} quotation ${status.toLowerCase()}`,
  )
}

export function applyConvert(
  data: Data,
  leadId: string,
  input: {
    pan: string
    address: boolean
    photo: boolean
    consent: boolean
    segment: Segment
    dob: string
    dependentName: string
    dependentRelation: string
  },
  actorId: string,
): Result {
  const lead = data.leads.find((item) => item.id === leadId)
  if (!lead) return fail(data, 'Lead not found')
  if (lead.status === 'Lost') return fail(data, 'A lost lead cannot be converted')
  if (lead.customerId) return fail(data, 'This lead is already a customer')
  if (!input.consent) return fail(data, 'Consent is required before opening a customer record')
  let masked: string | null = null
  if (input.pan.trim()) {
    masked = maskPan(input.pan)
    if (!masked) return fail(data, 'PAN should look like ABCDE1234F. Only the mask is stored.')
  }
  if (phoneTaken({ ...data, leads: data.leads.filter((item) => item.id !== lead.id) }, lead.phone)) {
    return fail(data, 'A customer with this phone already exists')
  }
  const customer: Customer = {
    id: uid('cu'),
    leadId: lead.id,
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    city: lead.city,
    dob: input.dob,
    segment: input.segment,
    agentId: lead.agentId,
    since: TODAY,
    kyc: 'Pending',
    kycDocs: {
      pan: Boolean(masked),
      address: input.address || Boolean(lead.govId),
      photo: input.photo || Boolean(lead.govId),
    },
    maskedPan: masked,
    govId: lead.govId,
    consent: { accepted: true, at: stamp(), purpose: CONSENT_PURPOSE },
    dependents:
      input.dependentName.trim() && input.dependentRelation.trim()
        ? [{ id: uid('dp'), name: input.dependentName.trim(), relation: input.dependentRelation.trim() }]
        : [],
  }
  return ok(
    {
      ...data,
      customers: [customer, ...data.customers],
      leads: data.leads.map((item) =>
        item.id === lead.id ? { ...item, status: 'Converted', customerId: customer.id } : item,
      ),
      quotations: data.quotations.map((quote) =>
        quote.leadId === lead.id ? { ...quote, customerId: customer.id } : quote,
      ),
      activities: pushActivity(data, {
        kind: 'Note',
        body: 'Lead converted. Consent recorded. KYC is still pending until it is verified.',
        entity: 'customer',
        entityId: customer.id,
        agentId: customer.agentId,
      }),
      audits: pushAudit(data, actorId, 'Consent recorded', `${customer.name} · ${CONSENT_PURPOSE}`),
    },
    `${customer.name} is a customer. KYC is still pending.`,
    { focus: { type: 'customer', id: customer.id }, view: 'customers' },
  )
}

export function applyGovId(
  data: Data,
  target: { type: 'lead' | 'customer'; id: string },
  input: { kind: GovIdKind; fileName: string },
): Result {
  const fileName = input.fileName.trim()
  if (!fileName) return fail(data, 'Choose a document to upload')
  if (!GOV_IDS.includes(input.kind)) return fail(data, 'Choose a government ID')
  const govId: GovId = { kind: input.kind, fileName, uploaded: stamp() }
  if (target.type === 'lead') {
    const lead = data.leads.find((item) => item.id === target.id)
    if (!lead) return fail(data, 'Lead not found')
    return ok(
      {
        ...data,
        leads: data.leads.map((item) => (item.id === lead.id ? { ...item, govId } : item)),
        activities: pushActivity(data, {
          kind: 'Note',
          body: `${input.kind} uploaded: ${fileName}`,
          entity: 'lead',
          entityId: lead.id,
          agentId: lead.agentId,
        }),
      },
      `${lead.name} uploaded ${input.kind}`,
    )
  }
  const customer = data.customers.find((item) => item.id === target.id)
  if (!customer) return fail(data, 'Customer not found')
  return ok(
    {
      ...data,
      customers: data.customers.map((item) =>
        item.id === customer.id
          ? { ...item, govId, kycDocs: { ...item.kycDocs, address: true, photo: true }, kyc: item.kyc === 'Verified' ? item.kyc : 'Pending' }
          : item,
      ),
      activities: pushActivity(data, {
        kind: 'Note',
        body: `${input.kind} uploaded: ${fileName}`,
        entity: 'customer',
        entityId: customer.id,
        agentId: customer.agentId,
      }),
    },
    `${customer.name} uploaded ${input.kind}`,
  )
}

export function applyKycDocs(
  data: Data,
  customerId: string,
  docs: Customer['kycDocs'],
  panInput: string,
): Result {
  const customer = data.customers.find((item) => item.id === customerId)
  if (!customer) return fail(data, 'Customer not found')
  let maskedPan = customer.maskedPan
  if (panInput.trim()) {
    const masked = maskPan(panInput)
    if (!masked) return fail(data, 'PAN should look like ABCDE1234F. Only the mask is stored.')
    maskedPan = masked
  }
  const nextDocs = { ...docs, pan: Boolean(maskedPan) && docs.pan }
  const incomplete = !nextDocs.pan || !nextDocs.address || !nextDocs.photo
  const kyc = customer.kyc === 'Verified' && incomplete ? 'Pending' : customer.kyc
  return ok(
    {
      ...data,
      customers: data.customers.map((item) =>
        item.id === customerId ? { ...item, kycDocs: nextDocs, maskedPan, kyc } : item,
      ),
    },
    incomplete && customer.kyc === 'Verified' ? 'KYC returned to pending' : 'KYC checklist updated',
  )
}

export function applyVerifyKyc(data: Data, customerId: string, actorId: string): Result {
  const customer = data.customers.find((item) => item.id === customerId)
  if (!customer) return fail(data, 'Customer not found')
  if (!customer.consent.accepted) return fail(data, 'Record consent before verifying KYC')
  const checklist = Boolean(customer.maskedPan && customer.kycDocs.pan && customer.kycDocs.address && customer.kycDocs.photo)
  if (!customer.govId && !checklist) {
    return fail(data, 'Upload a government ID, or complete the PAN, address, and photo checklist')
  }
  return ok(
    {
      ...data,
      customers: data.customers.map((item) => (item.id === customerId ? { ...item, kyc: 'Verified' } : item)),
      audits: pushAudit(data, actorId, 'KYC verified', customer.name),
    },
    `${customer.name} KYC verified`,
  )
}

export function applyRejectKyc(data: Data, customerId: string, actorId: string): Result {
  const customer = data.customers.find((item) => item.id === customerId)
  if (!customer) return fail(data, 'Customer not found')
  return ok(
    {
      ...data,
      customers: data.customers.map((item) => (item.id === customerId ? { ...item, kyc: 'Rejected' } : item)),
      audits: pushAudit(data, actorId, 'KYC rejected', customer.name),
    },
    `${customer.name} KYC rejected`,
  )
}

export function applyDependent(data: Data, customerId: string, name: string, relation: string): Result {
  const customer = data.customers.find((item) => item.id === customerId)
  if (!customer) return fail(data, 'Customer not found')
  if (name.trim().length < 2 || relation.trim().length < 2) return fail(data, 'Enter a name and relation')
  return ok(
    {
      ...data,
      customers: data.customers.map((item) =>
        item.id === customerId
          ? {
              ...item,
              dependents: [...item.dependents, { id: uid('dp'), name: name.trim(), relation: relation.trim() }],
            }
          : item,
      ),
    },
    `${name.trim()} added to the family`,
  )
}

export function applyPayment(
  data: Data,
  input: {
    quotationId?: string
    policyId?: string
    amount: number
    mode: PayMode
    receipt: string
    asDue: boolean
  },
  actorId: string,
): Result {
  const quote = input.quotationId ? data.quotations.find((item) => item.id === input.quotationId) : undefined
  const policy = input.policyId ? data.policies.find((item) => item.id === input.policyId) : undefined
  if (!quote && !policy) return fail(data, 'Choose a quotation or a policy')
  const customerId = quote?.customerId ?? policy?.customerId
  if (!customerId) return fail(data, 'Convert the lead before taking premium')
  if (input.amount <= 0) return fail(data, 'Amount must be above zero')
  if (!input.asDue && input.receipt.trim().length < 3) return fail(data, 'Enter a receipt number')
  const payment: Payment = {
    id: uid('pay'),
    customerId,
    quotationId: quote?.id,
    policyId: policy?.id,
    amount: Math.round(input.amount),
    due: TODAY,
    paidOn: input.asDue ? undefined : TODAY,
    status: input.asDue ? 'Due' : 'Paid',
    mode: input.asDue ? undefined : input.mode,
    receipt: input.asDue ? undefined : input.receipt.trim(),
  }
  const customer = data.customers.find((item) => item.id === customerId)
  return ok(
    {
      ...data,
      payments: [payment, ...data.payments],
      audits: pushAudit(
        data,
        actorId,
        input.asDue ? 'Premium due raised' : 'Premium received',
        `${customer?.name ?? 'Customer'} · ${payment.amount}`,
      ),
    },
    input.asDue ? 'Due raised. The policy is not issued by this step.' : 'Premium recorded. Issuance is still a separate step.',
  )
}

export function applyRefund(data: Data, paymentId: string, actorId: string): Result {
  const payment = data.payments.find((item) => item.id === paymentId)
  if (!payment) return fail(data, 'Payment not found')
  if (payment.status !== 'Paid') return fail(data, 'Only a received premium can be refunded')
  const customer = data.customers.find((item) => item.id === payment.customerId)
  return ok(
    {
      ...data,
      payments: data.payments.map((item) => (item.id === paymentId ? { ...item, status: 'Refunded' } : item)),
      audits: pushAudit(data, actorId, 'Premium refunded', `${customer?.name ?? 'Customer'} · ${payment.receipt ?? payment.id}`),
    },
    'Premium marked refunded',
  )
}

export function applyIssue(data: Data, quotationId: string, actorId: string): Result {
  const quote = data.quotations.find((item) => item.id === quotationId)
  if (!quote) return fail(data, 'Quotation not found')
  const blockers = issueBlockers(data, quote)
  if (blockers.length) return fail(data, blockers[0] ?? BLOCK.accepted)
  const customer = data.customers.find((item) => item.id === quote.customerId)
  const product = data.products.find((item) => item.id === quote.productId)
  if (!customer || !product) return fail(data, 'Quotation is missing a customer or product')
  const policy: Policy = {
    id: uid('pol'),
    number: nextPolicyNumber(data.policies, product.line),
    customerId: customer.id,
    quotationId: quote.id,
    insurerId: product.insurerId,
    productId: product.id,
    line: product.line,
    premium: quote.premium,
    sumInsured: quote.sumInsured,
    status: 'Active',
    start: TODAY,
    end: addYears(TODAY, 1),
    agentId: customer.agentId,
    cover: product.name,
    endorsements: [],
  }
  return ok(
    {
      ...data,
      policies: [policy, ...data.policies],
      proposals: data.proposals.map((proposal) =>
        proposal.quotationId === quote.id
          ? { ...proposal, status: 'Policy issued' as const, updated: TODAY, note: `Recorded as ${policy.number}.` }
          : proposal,
      ),
      payments: data.payments.map((payment) =>
        payment.quotationId === quote.id && payment.status === 'Paid' ? { ...payment, policyId: policy.id } : payment,
      ),
      commissions: [makeCommission(policy), ...data.commissions],
      activities: pushActivity(data, {
        kind: 'Note',
        body: `Policy ${policy.number} issued.`,
        entity: 'customer',
        entityId: customer.id,
        agentId: customer.agentId,
      }),
      audits: pushAudit(data, actorId, 'Policy issued', `${policy.number} · ${customer.name}`),
    },
    `Issued ${policy.number}`,
    { focus: { type: 'policy', id: policy.id }, view: 'policies' },
  )
}

export function applyEndorsement(data: Data, policyId: string, note: string, actorId: string): Result {
  const policy = data.policies.find((item) => item.id === policyId)
  if (!policy) return fail(data, 'Policy not found')
  if (note.trim().length < 3) return fail(data, 'Describe the endorsement')
  const customer = data.customers.find((item) => item.id === policy.customerId)
  return ok(
    {
      ...data,
      policies: data.policies.map((item) =>
        item.id === policyId
          ? { ...item, endorsements: [...item.endorsements, { at: TODAY, note: note.trim() }] }
          : item,
      ),
      audits: pushAudit(data, actorId, 'Endorsement added', `${policy.number} · ${customer?.name ?? ''}`),
    },
    'Endorsement recorded',
  )
}

export function applyCancel(data: Data, policyId: string, actorId: string): Result {
  const policy = data.policies.find((item) => item.id === policyId)
  if (!policy) return fail(data, 'Policy not found')
  if (policy.status === 'Cancelled' || policy.status === 'Expired') return fail(data, 'This policy is already closed')
  const customer = data.customers.find((item) => item.id === policy.customerId)
  return ok(
    {
      ...data,
      policies: data.policies.map((item) => (item.id === policyId ? { ...item, status: 'Cancelled' } : item)),
      reminders: data.reminders.map((reminder) =>
        reminder.policyId === policyId && reminder.status === 'Open' ? { ...reminder, status: 'Lapsed' } : reminder,
      ),
      audits: pushAudit(data, actorId, 'Policy cancelled', `${policy.number} · ${customer?.name ?? ''}`),
    },
    `${policy.number} cancelled`,
  )
}

export function applyClaim(
  data: Data,
  input: { policyId: string; peril: string; amount: number; note: string },
  actorId: string,
  handlerId: string,
): Result {
  const policy = data.policies.find((item) => item.id === input.policyId)
  if (!policy) return fail(data, 'Policy not found')
  if (!inForce(policy)) return fail(data, 'Claims are registered against an in-force policy')
  if (input.peril.trim().length < 3) return fail(data, 'Describe the loss')
  if (input.amount <= 0) return fail(data, 'Estimated amount must be above zero')
  const claim: Claim = {
    id: uid('cl'),
    number: nextClaimNumber(data.claims),
    policyId: policy.id,
    customerId: policy.customerId,
    peril: input.peril.trim(),
    amount: Math.round(input.amount),
    status: 'Initiated',
    handlerId,
    insurerNote: input.note.trim(),
    filed: TODAY,
    docs: defaultClaimDocs(policy.line),
  }
  const customer = data.customers.find((item) => item.id === policy.customerId)
  return ok(
    {
      ...data,
      claims: [claim, ...data.claims],
      activities: pushActivity(data, {
        kind: 'Note',
        body: input.note.trim() || `Claim ${claim.number} registered.`,
        entity: 'claim',
        entityId: claim.id,
        agentId: policy.agentId,
      }),
      audits: pushAudit(data, actorId, 'Claim registered', `${claim.number} · ${customer?.name ?? ''}`),
    },
    `${claim.number} registered`,
    { focus: { type: 'claim', id: claim.id }, view: 'claims' },
  )
}

export function applyClaimDocs(data: Data, claimId: string, docs: DocFlag[]): Result {
  const claim = data.claims.find((item) => item.id === claimId)
  if (!claim) return fail(data, 'Claim not found')
  return ok(
    {
      ...data,
      claims: data.claims.map((item) => (item.id === claimId ? { ...item, docs } : item)),
    },
    'Document checklist updated',
  )
}

export function applyClaimStatus(
  data: Data,
  claimId: string,
  status: ClaimStatus,
  input: { note: string; settlement?: number },
  actorId: string,
): Result {
  const claim = data.claims.find((item) => item.id === claimId)
  if (!claim) return fail(data, 'Claim not found')
  if (!CLAIM_NEXT[claim.status].includes(status)) return fail(data, 'That claim step is not available')
  if (status === 'Settled') {
    if (!input.settlement || input.settlement <= 0) return fail(data, 'Enter the settlement amount')
  }
  const customer = data.customers.find((item) => item.id === claim.customerId)
  const next: Claim = {
    ...claim,
    status,
    insurerNote: input.note.trim() || claim.insurerNote,
    settlement: status === 'Settled' ? Math.round(input.settlement ?? claim.amount) : claim.settlement,
  }
  return ok(
    {
      ...data,
      claims: data.claims.map((item) => (item.id === claimId ? next : item)),
      audits: pushAudit(
        data,
        actorId,
        `Claim ${status.toLowerCase()}`,
        `${claim.number} · ${customer?.name ?? ''}`,
      ),
    },
    `${claim.number} marked ${status.toLowerCase()}`,
  )
}

export function applyActivity(
  data: Data,
  input: { entity: Activity['entity']; entityId: string; kind: ActivityKind; body: string; agentId: string },
): Result {
  if (input.body.trim().length < 2) return fail(data, 'Write a short note')
  return ok(
    {
      ...data,
      activities: pushActivity(data, { ...input, body: input.body.trim() }),
    },
    'Note added to the record',
  )
}

export function applyReminderDone(data: Data, reminderId: string): Result {
  const reminder = data.reminders.find((item) => item.id === reminderId)
  if (!reminder || reminder.status !== 'Open') return fail(data, 'That reminder is already closed')
  const policy = data.policies.find((item) => item.id === reminder.policyId)
  const customer = policy ? data.customers.find((item) => item.id === policy.customerId) : undefined
  return ok(
    {
      ...data,
      reminders: data.reminders.map((item) => (item.id === reminderId ? { ...item, status: 'Done' } : item)),
      activities: policy
        ? pushActivity(data, {
            kind: 'Call',
            body: `${reminder.window}-day renewal call logged.`,
            entity: 'customer',
            entityId: policy.customerId,
            agentId: policy.agentId,
          })
        : data.activities,
    },
    `Call logged for ${customer?.name ?? 'the client'}`,
  )
}

export function applyRenew(
  data: Data,
  policyId: string,
  input: { premium: number; mode: PayMode; receipt: string },
  actorId: string,
): Result {
  const policy = data.policies.find((item) => item.id === policyId)
  if (!policy) return fail(data, 'Policy not found')
  if (policy.status !== 'Active') return fail(data, 'Only an in-force policy can be renewed here')
  if (data.policies.some((item) => item.priorPolicyId === policy.id && item.status !== 'Cancelled')) {
    return fail(data, 'The next term is already on the book')
  }
  if (input.premium <= 0) return fail(data, 'Premium must be above zero')
  if (input.receipt.trim().length < 3) return fail(data, 'Enter a receipt number')
  const start = policy.end
  const nextPolicy: Policy = {
    id: uid('pol'),
    number: nextPolicyNumber(data.policies, policy.line),
    customerId: policy.customerId,
    insurerId: policy.insurerId,
    productId: policy.productId,
    line: policy.line,
    premium: Math.round(input.premium),
    sumInsured: policy.sumInsured,
    status: daysUntil(start) > 0 ? 'Issued' : 'Active',
    start,
    end: addYears(start, 1),
    agentId: policy.agentId,
    cover: `Renewal of ${policy.number}. ${policy.cover}`,
    endorsements: [],
    priorPolicyId: policy.id,
  }
  const payment: Payment = {
    id: uid('pay'),
    customerId: policy.customerId,
    policyId: nextPolicy.id,
    amount: nextPolicy.premium,
    due: TODAY,
    paidOn: TODAY,
    status: 'Paid',
    mode: input.mode,
    receipt: input.receipt.trim(),
  }
  const customer = data.customers.find((item) => item.id === policy.customerId)
  return ok(
    {
      ...data,
      policies: [nextPolicy, ...data.policies],
      payments: [payment, ...data.payments],
      commissions: [makeCommission(nextPolicy), ...data.commissions],
      reminders: data.reminders.map((reminder) =>
        reminder.policyId === policy.id && reminder.status !== 'Lapsed'
          ? { ...reminder, status: 'Renewed' }
          : reminder,
      ),
      activities: pushActivity(data, {
        kind: 'Note',
        body: `Renewed as ${nextPolicy.number}. Receipt ${payment.receipt}.`,
        entity: 'customer',
        entityId: policy.customerId,
        agentId: policy.agentId,
      }),
      audits: pushAudit(data, actorId, 'Policy renewed', `${policy.number} → ${nextPolicy.number}`),
    },
    `Next term ${nextPolicy.number} bound for ${customer?.name ?? 'the client'}`,
    { focus: { type: 'policy', id: nextPolicy.id }, view: 'policies' },
  )
}

export function applyAgent(
  data: Data,
  input: { name: string; region: string; phone: string },
  actorId: string,
): Result {
  const name = input.name.trim()
  const phone = normalizePhone(input.phone)
  const region = input.region.trim()
  if (name.length < 2) return fail(data, 'Enter the agent name')
  if (!phone) return fail(data, 'Enter a 10-digit Indian mobile number')
  if (region.length < 2) return fail(data, 'Enter a region')
  if (data.agents.some((agent) => agent.phone === phone) || data.users.some((user) => user.name.toLowerCase() === name.toLowerCase())) {
    return fail(data, 'An agent with this name or phone already exists')
  }
  const agentId = uid('ag')
  const userId = uid('us')
  return ok(
    {
      ...data,
      agents: [...data.agents, { id: agentId, name, region, phone, active: true, target: 800000 }],
      users: [...data.users, { id: userId, name, roles: ['Agent'], agentId }],
      audits: pushAudit(data, actorId, 'Agent added', `${name} · ${region}`),
    },
    `${name} can sign in from the desk switcher`,
    { view: 'team' },
  )
}

export function applyCommission(data: Data, commissionId: string, status: CommissionStatus, actorId: string): Result {
  const commission = data.commissions.find((item) => item.id === commissionId)
  if (!commission) return fail(data, 'Commission not found')
  if (commission.status === 'Paid') return fail(data, 'This commission is already paid')
  if (status === 'Payable' && commission.status !== 'Accrued') return fail(data, 'Only accrued commission can be approved')
  if (status === 'Paid' && commission.status === 'Accrued') {
    return fail(data, 'Approve the commission before it is paid')
  }
  const policy = data.policies.find((item) => item.id === commission.policyId)
  const agent = data.agents.find((item) => item.id === commission.agentId)
  return ok(
    {
      ...data,
      commissions: data.commissions.map((item) => (item.id === commissionId ? { ...item, status } : item)),
      audits: pushAudit(data, actorId, `Commission ${status.toLowerCase()}`, `${agent?.name ?? ''} · ${policy?.number ?? ''}`),
    },
    `Commission marked ${status.toLowerCase()}`,
  )
}

export function applySubmitProposal(data: Data, quotationId: string, actorId: string): Result {
  const quote = data.quotations.find((item) => item.id === quotationId)
  if (!quote) return fail(data, 'Quotation not found')
  if (quote.status !== 'Accepted') return fail(data, 'Accept the quotation before submitting a proposal')
  if (data.proposals.some((item) => item.quotationId === quote.id)) return fail(data, 'A proposal is already on file')
  const ops = data.users.find((user) => user.roles.includes('Policy Operations'))
  const proposal: Proposal = {
    id: uid('prp'),
    quotationId: quote.id,
    customerId: quote.customerId,
    leadId: quote.leadId,
    status: 'Submitted',
    note: 'Submitted for document check. The insurer has not decided the risk.',
    assigneeId: ops?.id ?? actorId,
    updated: TODAY,
  }
  const person = quote.customerId
    ? data.customers.find((item) => item.id === quote.customerId)?.name
    : data.leads.find((item) => item.id === quote.leadId)?.name
  return ok(
    {
      ...data,
      proposals: [proposal, ...data.proposals],
      audits: pushAudit(data, actorId, 'Proposal submitted', person ?? quote.id),
    },
    'Proposal submitted to policy operations',
    { view: 'proposals' },
  )
}

export function applyProposalStatus(
  data: Data,
  proposalId: string,
  status: ProposalStatus,
  note: string,
  actorId: string,
): Result {
  const proposal = data.proposals.find((item) => item.id === proposalId)
  if (!proposal) return fail(data, 'Proposal not found')
  if (status === 'Policy issued') return fail(data, 'Record the issued policy from the policies desk')
  if (!PROPOSAL_NEXT[proposal.status].includes(status)) return fail(data, 'That proposal step is not available')
  const quote = data.quotations.find((item) => item.id === proposal.quotationId)
  const person = proposal.customerId
    ? data.customers.find((item) => item.id === proposal.customerId)?.name
    : data.leads.find((item) => item.id === proposal.leadId)?.name
  return ok(
    {
      ...data,
      proposals: data.proposals.map((item) =>
        item.id === proposalId
          ? { ...item, status, note: note.trim() || item.note, updated: TODAY }
          : item,
      ),
      audits: pushAudit(data, actorId, `Proposal ${status.toLowerCase()}`, `${person ?? quote?.id ?? ''} · ${quote?.line ?? ''}`),
    },
    status === 'Approved' ? 'Insurer accepted the proposal. The policy can now be recorded.' : `Proposal marked ${status.toLowerCase()}`,
    { view: 'proposals' },
  )
}

function nextTicketNumber(tickets: Ticket[]) {
  const seqs = tickets.map((ticket) => Number(ticket.number.replace(/\D/g, '')))
  const seq = Math.max(100, ...seqs.filter((value) => !Number.isNaN(value))) + 1
  return `SRV-${seq}`
}

export function applyTicket(
  data: Data,
  input: { customerId: string; kind: TicketKind; subject: string; department: Department },
  actorId: string,
): Result {
  const customer = data.customers.find((item) => item.id === input.customerId)
  if (!customer) return fail(data, 'Choose a customer')
  if (input.subject.trim().length < 3) return fail(data, 'Describe the request')
  const ticket: Ticket = {
    id: uid('tk'),
    number: nextTicketNumber(data.tickets),
    customerId: customer.id,
    kind: input.kind,
    subject: input.subject.trim(),
    status: 'Open',
    department: input.department,
    ownerId: actorId,
    opened: TODAY,
    note: '',
  }
  return ok(
    {
      ...data,
      tickets: [ticket, ...data.tickets],
      audits: pushAudit(data, actorId, 'Ticket opened', `${ticket.number} · ${customer.name}`),
    },
    `${ticket.number} opened`,
    { view: 'tickets' },
  )
}

export function applyTicketStatus(
  data: Data,
  ticketId: string,
  status: TicketStatus,
  note: string,
  actorId: string,
): Result {
  const ticket = data.tickets.find((item) => item.id === ticketId)
  if (!ticket) return fail(data, 'Ticket not found')
  if (ticket.status === 'Resolved') return fail(data, 'This ticket is already resolved')
  const customer = data.customers.find((item) => item.id === ticket.customerId)
  return ok(
    {
      ...data,
      tickets: data.tickets.map((item) =>
        item.id === ticketId ? { ...item, status, note: note.trim() || item.note } : item,
      ),
      audits: pushAudit(data, actorId, `Ticket ${status.toLowerCase()}`, `${ticket.number} · ${customer?.name ?? ''}`),
    },
    `${ticket.number} marked ${status.toLowerCase()}`,
  )
}

export type DeskMetrics = {
  customers: number
  activePolicies: number
  premiumInForce: number
  collected: number
  outstanding: number
  openClaims: number
  reserve: number
  followUps: Lead[]
  ready: Quotation[]
  windows: Record<ReminderWindow, number>
  renewalRate: number | null
  byLine: { line: Line; premium: number }[]
  byAgent: { agentId: string; name: string; premium: number; customers: number; leads: number }[]
}

export function metrics(book: Data): DeskMetrics {
  const active = book.policies.filter((policy) => policy.status === 'Active')
  const premiumInForce = active.reduce((sum, policy) => sum + policy.premium, 0)
  const collected = book.payments.filter((payment) => payment.status === 'Paid').reduce((sum, payment) => sum + payment.amount, 0)
  const outstanding = book.payments
    .filter((payment) => payment.status === 'Due' || payment.status === 'Overdue')
    .reduce((sum, payment) => sum + payment.amount, 0)
  const open = book.claims.filter((claim) => claimOpen(claim.status))
  const closed = book.reminders.filter(
    (reminder) => reminder.window === 30 && (reminder.status === 'Renewed' || reminder.status === 'Lapsed'),
  )
  const renewed = closed.filter((reminder) => reminder.status === 'Renewed').length
  const byLine = LINES.map((line) => ({
    line,
    premium: active.filter((policy) => policy.line === line).reduce((sum, policy) => sum + policy.premium, 0),
  })).filter((row) => row.premium > 0)
  const byAgent = book.agents.map((agent) => ({
    agentId: agent.id,
    name: agent.name,
    premium: active.filter((policy) => policy.agentId === agent.id).reduce((sum, policy) => sum + policy.premium, 0),
    customers: book.customers.filter((customer) => customer.agentId === agent.id).length,
    leads: book.leads.filter((lead) => lead.agentId === agent.id && lead.status !== 'Converted' && lead.status !== 'Lost').length,
  }))
  return {
    customers: book.customers.length,
    activePolicies: active.length,
    premiumInForce,
    collected,
    outstanding,
    openClaims: open.length,
    reserve: open.reduce((sum, claim) => sum + claim.amount, 0),
    followUps: book.leads
      .filter((lead) => lead.followUp && lead.followUp <= TODAY && lead.status !== 'Converted' && lead.status !== 'Lost')
      .sort((a, b) => (a.followUp ?? '').localeCompare(b.followUp ?? '')),
    ready: book.quotations.filter((quote) => issueBlockers(book, quote).length === 0),
    windows: {
      30: book.reminders.filter((reminder) => reminder.window === 30 && reminder.status === 'Open').length,
      15: book.reminders.filter((reminder) => reminder.window === 15 && reminder.status === 'Open').length,
      7: book.reminders.filter((reminder) => reminder.window === 7 && reminder.status === 'Open').length,
    },
    renewalRate: closed.length ? renewed / closed.length : null,
    byLine,
    byAgent,
  }
}
