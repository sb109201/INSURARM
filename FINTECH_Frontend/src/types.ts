export const LINES = ['Motor', 'Health', 'Life', 'Home', 'Commercial'] as const
export type Line = (typeof LINES)[number]

export const SOURCES = ['Website', 'Agent', 'Referral', 'Walk-in', 'Campaign', 'Policybazaar', 'Import'] as const
export type Source = (typeof SOURCES)[number]

export const ASSIGNMENT_RULES = ['Round robin', 'Manual'] as const
export type AssignmentRule = (typeof ASSIGNMENT_RULES)[number]

export type SourceRule = {
  source: Source
  enabled: boolean
  rule: AssignmentRule
}

export const LEAD_STATUSES = ['New', 'Contacted', 'Follow-up', 'Quoted', 'Converted', 'Lost'] as const
export type LeadStatus = (typeof LEAD_STATUSES)[number]

export const QUOTE_STATUSES = ['Draft', 'Sent', 'Accepted', 'Declined', 'Expired'] as const
export type QuoteStatus = (typeof QUOTE_STATUSES)[number]

export const POLICY_STATUSES = ['Issued', 'Active', 'Expired', 'Cancelled'] as const
export type PolicyStatus = (typeof POLICY_STATUSES)[number]

export const PAYMENT_STATUSES = ['Due', 'Paid', 'Overdue', 'Refunded'] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

export const PAY_MODES = ['UPI', 'NEFT', 'Cheque', 'Card'] as const
export type PayMode = (typeof PAY_MODES)[number]

export const CLAIM_STATUSES = [
  'Initiated',
  'Documents pending',
  'Submitted to insurer',
  'Under review',
  'Approved',
  'Rejected',
  'Settled',
  'Closed',
] as const
export type ClaimStatus = (typeof CLAIM_STATUSES)[number]

export const ROLES = ['Admin', 'Sales Manager', 'Agent', 'Operations', 'Claims Officer'] as const
export type Role = (typeof ROLES)[number]

export const PROPOSAL_STATUSES = [
  'Submitted',
  'Document check',
  'Insurer review',
  'More information',
  'Approved',
  'Rejected',
  'Policy issued',
] as const
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number]

export const TICKET_KINDS = ['Document', 'Address change', 'Nominee', 'Renewal', 'Claim status', 'Premium'] as const
export type TicketKind = (typeof TICKET_KINDS)[number]

export const TICKET_STATUSES = ['Open', 'Assigned', 'Waiting', 'Resolved'] as const
export type TicketStatus = (typeof TICKET_STATUSES)[number]

export const DEPARTMENTS = ['Support', 'Policy Operations', 'Claims', 'Sales'] as const
export type Department = (typeof DEPARTMENTS)[number]

export const VIEWS = [
  'desk',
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
  'followups',
  'reports',
] as const
export type View = (typeof VIEWS)[number]

export const SEGMENTS = ['Retail', 'SME', 'HNI'] as const
export type Segment = (typeof SEGMENTS)[number]

export const ACTIVITY_KINDS = ['Call', 'Meeting', 'Note', 'Follow-up'] as const
export type ActivityKind = (typeof ACTIVITY_KINDS)[number]

export type CommissionStatus = 'Accrued' | 'Payable' | 'Paid'
export type ReminderStatus = 'Open' | 'Done' | 'Renewed' | 'Lapsed'
export type ReminderWindow = 30 | 15 | 7
export type KycStatus = 'Pending' | 'Submitted' | 'Verified' | 'Rejected' | 'On hold'

export type DocFlag = { label: string; received: boolean }
export type Endorsement = { at: string; note: string }
export type Dependent = { id: string; name: string; relation: string }
export type Nominee = { name: string; relation: string; share: number }

export type User = {
  id: string
  name: string
  roles: Role[]
  agentId?: string
  managerId?: string
}

export type Agent = {
  id: string
  name: string
  region: string
  phone: string
  active: boolean
  target: number
}

export type Insurer = { id: string; name: string }

export type Product = {
  id: string
  insurerId: string
  line: Line
  name: string
}

export const GOV_IDS = ['PAN', 'Passport', 'Voter ID', 'Driving licence'] as const
export type GovIdKind = (typeof GOV_IDS)[number]

export type GovId = {
  kind: GovIdKind
  fileName: string
  uploaded: string
}

export type Lead = {
  id: string
  name: string
  phone: string
  email: string
  city: string
  line: Line
  source: Source
  status: LeadStatus
  agentId: string
  requirement: string
  followUp: string | null
  attempts?: number
  created: string
  lostReason?: string
  customerId?: string
  govId?: GovId
  kyc?: KycStatus
  kycReason?: string
}

export type Customer = {
  id: string
  leadId?: string
  name: string
  phone: string
  email: string
  city: string
  dob: string
  segment: Segment
  agentId: string
  since: string
  kyc: KycStatus
  kycReason?: string
  kycDocs: { pan: boolean; address: boolean; photo: boolean }
  maskedPan: string | null
  govId?: GovId
  consent: { accepted: boolean; at: string | null; purpose: string }
  dependents: Dependent[]
}

export type Quotation = {
  id: string
  leadId?: string
  customerId?: string
  insurerId: string
  productId: string
  line: Line
  premium: number
  sumInsured: number
  status: QuoteStatus
  validUntil: string
  agentId: string
  created: string
}

export type Policy = {
  id: string
  number: string
  customerId: string
  quotationId?: string
  insurerId: string
  productId: string
  line: Line
  premium: number
  sumInsured: number
  status: PolicyStatus
  start: string
  end: string
  agentId: string
  cover: string
  endorsements: Endorsement[]
  nominee?: Nominee
  priorPolicyId?: string
}

export type Payment = {
  id: string
  customerId: string
  quotationId?: string
  policyId?: string
  amount: number
  due: string
  paidOn?: string
  status: PaymentStatus
  mode?: PayMode
  receipt?: string
}

export type Claim = {
  id: string
  number: string
  policyId: string
  customerId: string
  peril: string
  amount: number
  settlement?: number
  status: ClaimStatus
  handlerId: string
  insurerNote: string
  incident?: string
  filed: string
  docs: DocFlag[]
}

export type Commission = {
  id: string
  policyId: string
  agentId: string
  rate: number
  amount: number
  status: CommissionStatus
}

export type Activity = {
  id: string
  at: string
  kind: ActivityKind
  body: string
  entity: 'lead' | 'customer' | 'claim'
  entityId: string
  agentId: string
}

export type Reminder = {
  id: string
  policyId: string
  window: ReminderWindow
  due: string
  status: ReminderStatus
  assigneeId: string
  reason?: string
}

export type Audit = {
  id: string
  at: string
  actorId: string
  action: string
  detail: string
}

export type Proposal = {
  id: string
  quotationId: string
  customerId?: string
  leadId?: string
  status: ProposalStatus
  note: string
  assigneeId: string
  updated: string
}

export type Ticket = {
  id: string
  number: string
  customerId: string
  kind: TicketKind
  subject: string
  status: TicketStatus
  department: Department
  ownerId: string
  opened: string
  note: string
}

export type Data = {
  version: 7
  users: User[]
  agents: Agent[]
  insurers: Insurer[]
  products: Product[]
  leads: Lead[]
  customers: Customer[]
  quotations: Quotation[]
  proposals: Proposal[]
  policies: Policy[]
  payments: Payment[]
  claims: Claim[]
  commissions: Commission[]
  activities: Activity[]
  reminders: Reminder[]
  tickets: Ticket[]
  audits: Audit[]
  sourceRules?: SourceRule[]
}

export type Focus =
  | { type: 'lead'; id: string }
  | { type: 'customer'; id: string }
  | { type: 'policy'; id: string }
  | { type: 'claim'; id: string }

export type Modal =
  | { type: 'lead' }
  | { type: 'import' }
  | { type: 'quote'; leadId?: string; customerId?: string }
  | { type: 'convert'; leadId: string }
  | { type: 'payment'; quotationId?: string; policyId?: string }
  | { type: 'claim'; policyId?: string }
  | { type: 'renew'; policyId: string }
  | { type: 'agent' }
  | { type: 'ticket' }

export type Result = {
  ok: boolean
  message: string
  data: Data
  focus?: Focus
  view?: View
}

export const CONSENT_PURPOSE =
  'To service policies, send renewal reminders, and contact you about claims.'
