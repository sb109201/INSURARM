import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createContext, useContext } from 'react'
import { allows, canSee, deskKind } from './access.ts'
import { seedData } from './seed.ts'
import {
  applyActivity,
  applyAgent,
  applyStaff,
  applyUpdateUser,
  applyAssign,
  applyAssignMany,
  applyRoundRobin,
  applySourceRule,
  applyCancel,
  applyClaim,
  applyClaimDocs,
  applyClaimStatus,
  applyCommission,
  applyContacted,
  applyInterested,
  applyNotConnected,
  applyConvert,
  applyCreateLead,
  applyCreateQuote,
  applyDependent,
  applyEndorsement,
  applySetNominee,
  applyFollowUp,
  applyImport,
  applyIssue,
  applyGovId,
  applyKycDocs,
  applyLost,
  applyPayment,
  applyQuoteStatus,
  applyRefund,
  applyKycDecision,
  applyRejectKyc,
  applyReminderDone,
  applyProposalStatus,
  applyLoseRenewal,
  applyRenew,
  applySubmitProposal,
  applyTicket,
  applyTicketStatus,
  applyVerifyKyc,
  normalize,
  recordVisible,
  scopeBook,
  type LeadInput,
} from './rules.ts'
import type {
  Activity,
  ActivityKind,
  AssignmentRule,
  ClaimStatus,
  CommissionStatus,
  Data,
  DocFlag,
  Focus,
  GovIdKind,
  Modal,
  Department,
  PayMode,
  ProposalStatus,
  QuoteStatus,
  Result,
  Role,
  Segment,
  Source,
  TicketKind,
  TicketStatus,
  User,
  View,
} from './types.ts'

const STORAGE_KEY = 'nivaara-broker-v7'
const USER_KEY = 'nivaara-user'

const CrmContext = createContext<Crm | null>(null)

function load(): Data {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return normalize(seedData())
    const parsed = JSON.parse(raw) as Data
    if (
      parsed?.version !== 7 ||
      !Array.isArray(parsed.users) ||
      !Array.isArray(parsed.policies) ||
      !Array.isArray(parsed.leads) ||
      !Array.isArray(parsed.proposals) ||
      !Array.isArray(parsed.tickets)
    ) {
      return normalize(seedData())
    }
    return normalize(parsed)
  } catch {
    return normalize(seedData())
  }
}

function loadUser() {
  return sessionStorage.getItem(USER_KEY) || 'us1'
}

export function CrmProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data>(load)
  const [userId, setUserId] = useState(loadUser)
  const [view, setViewState] = useState<View>('desk')
  const [preset, setPreset] = useState<string | null>(null)
  function setView(next: View) {
    setPreset(null)
    setViewState(next)
  }
  function openList(next: View, key: string) {
    setPreset(key)
    setViewState(next)
  }
  const [opened, setOpened] = useState(false)
  const [query, setQuery] = useState('')
  const [focus, setFocus] = useState<Focus | null>(null)
  const [modal, setModal] = useState<Modal | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const dataRef = useRef(data)
  dataRef.current = data

  const fallback = data.users.find((item) => item.roles.includes('Admin')) ?? data.users[0]
  const user = data.users.find((item) => item.id === userId) ?? fallback
  if (user && user.id !== userId) setUserId(user.id)
  if (user && !canSee(view, user)) setView('desk')
  if (user && focus && !recordVisible(data, user, focus)) setFocus(null)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  }, [data])

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== STORAGE_KEY || !event.newValue) return
      try {
        const next = JSON.parse(event.newValue) as Data
        if (next.version !== 7) return
        const current = dataRef.current
        const signedIn = current.users.find((item) => item.id === userId)
        const agentId = signedIn?.agentId
        if (agentId) {
          const known = new Set(current.quotations.filter((quote) => quote.status === 'Accepted').map((quote) => quote.id))
          const arrived = next.quotations.find(
            (quote) => quote.agentId === agentId && quote.status === 'Accepted' && !known.has(quote.id),
          )
          if (arrived) {
            const person =
              next.customers.find((item) => item.id === arrived.customerId)?.name ??
              next.leads.find((item) => item.id === arrived.leadId)?.name ??
              'The customer'
            setToast(`${person} accepted the quotation`)
          }
          const knownRejected = new Set(current.proposals.filter((proposal) => proposal.status === 'Rejected').map((proposal) => proposal.id))
          const rejected = next.proposals.find((proposal) => proposal.status === 'Rejected' && !knownRejected.has(proposal.id))
          const rejectedQuote = rejected ? next.quotations.find((quote) => quote.id === rejected.quotationId) : undefined
          if (rejected && rejectedQuote?.agentId === agentId) {
            const person =
              next.customers.find((item) => item.id === rejected.customerId)?.name ??
              next.leads.find((item) => item.id === rejected.leadId)?.name ??
              'The customer'
            setToast(`Insurer rejected ${person}. Offer another plan.`)
          }
          const before = new Map(current.claims.map((claim) => [claim.id, claim.status]))
          const moved = next.claims.find((claim) => {
            const policy = next.policies.find((item) => item.id === claim.policyId)
            return policy?.agentId === agentId && before.get(claim.id) !== claim.status
          })
          if (moved) setToast(`${moved.number} is now ${moved.status}`)
          const kycChanged = [...next.customers, ...next.leads].find((person) => {
            if (person.agentId !== agentId) return false
            if (person.kyc !== 'Rejected' && person.kyc !== 'On hold') return false
            const previous = [...current.customers, ...current.leads].find((item) => item.id === person.id)
            return previous?.kyc !== person.kyc
          })
          if (kycChanged) {
            const outcome = kycChanged.kyc === 'Rejected' ? 'rejected' : 'put on hold'
            setToast(`${kycChanged.name} KYC was ${outcome}. ${kycChanged.kycReason ?? ''}`)
          }
        }
        if (signedIn && allows(signedIn, 'claims.review')) {
          const arrived = [...next.customers, ...next.leads].find((person) => {
            if (person.kyc !== 'Submitted') return false
            const previous = [...current.customers, ...current.leads].find((item) => item.id === person.id)
            return previous?.kyc !== 'Submitted'
          })
          if (arrived) setToast(`${arrived.name} sent KYC to check`)
        }
        setData(normalize(next))
      } catch {
        return
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [userId])

  useEffect(() => {
    if (!user) return
    sessionStorage.setItem(USER_KEY, user.id)
  }, [user])

  useEffect(() => {
    if (opened || !user) return
    setOpened(true)
    if (deskKind(user) === 'agent') setView('desk')
  }, [opened, user])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3600)
    return () => window.clearTimeout(timer)
  }, [toast])

  const book = useMemo(() => (user ? scopeBook(data, user) : data), [data, user])
  if (!user) return <p className="empty">The book could not be loaded.</p>

  function run(result: Result) {
    if (result.ok) {
      setData(normalize(result.data))
      if (result.focus) setFocus(result.focus)
      if (result.view) setView(result.view)
      setModal(null)
    }
    setToast(result.message)
  }

  function owns(agentId: string) {
    if (!user) return 'Sign in first'
    if (allows(user, 'users.manage') || allows(user, 'leads.view_team') || allows(user, 'policies.issue_record')) return null
    if (allows(user, 'leads.view_own')) {
      if (user.agentId !== agentId) return 'This record is assigned to another agent'
      return null
    }
    return 'This sits with the sales desk'
  }

  const api: Crm = {
    data,
    book,
    user,
    view,
    query,
    focus,
    modal,
    toast,
    preset,
    setView,
    openList,
    setQuery,
    setUser(id: string) {
      setUserId(id)
      setPreset(null)
      setModal(null)
      setQuery('')
      setFocus(null)
      setView('desk')
    },
    openFocus(next: Focus) {
      setFocus(next)
    },
    closeFocus() {
      setFocus(null)
    },
    openModal(next: Modal) {
      setModal(next)
    },
    closeModal() {
      setModal(null)
    },
    dismissToast() {
      setToast(null)
    },
    createLead(input: LeadInput) {
      if (!user || !allows(user, 'leads.create')) return setToast('This account cannot register leads')
      const agentId = allows(user, 'leads.view_own') && !allows(user, 'leads.assign') ? user.agentId ?? '' : input.agentId
      const denied = owns(agentId)
      if (denied) return setToast(denied)
      run(applyCreateLead(data, { ...input, agentId }, user.id))
    },
    importLeads(text: string, agentId: string) {
      if (!user || !allows(user, 'leads.create')) return setToast('This account cannot import leads')
      const assigned = allows(user, 'leads.view_own') && !allows(user, 'leads.assign') ? user.agentId ?? '' : agentId
      const denied = owns(assigned)
      if (denied) return setToast(denied)
      run(applyImport(data, text, assigned, user.id))
    },
    assignLead(leadId: string, agentId: string) {
      if (!user || !allows(user, 'leads.assign')) return setToast('Lead assignment sits with the sales manager')
      run(applyAssign(data, leadId, agentId, user.id))
    },
    distributeLeads() {
      if (!user || !allows(user, 'leads.assign')) return setToast('Lead assignment sits with the sales manager')
      run(applyRoundRobin(data, user.id))
    },
    assignLeads(leadIds: string[], agentId: string) {
      if (!user || !allows(user, 'leads.assign')) return setToast('Lead assignment sits with the sales manager')
      run(applyAssignMany(data, leadIds, agentId, user.id))
    },
    markContacted(leadId: string) {
      const lead = data.leads.find((item) => item.id === leadId)
      if (!lead || !user) return
      const denied = owns(lead.agentId)
      if (denied) return setToast(denied)
      run(applyContacted(data, leadId))
    },
    markInterested(leadId: string) {
      const lead = data.leads.find((item) => item.id === leadId)
      if (!lead || !user) return
      const denied = owns(lead.agentId)
      if (denied) return setToast(denied)
      const result = applyInterested(data, leadId)
      run(result)
      if (result.ok) setModal({ type: 'quote', leadId })
    },
    markNotConnected(leadId: string) {
      const lead = data.leads.find((item) => item.id === leadId)
      if (!lead || !user) return
      const denied = owns(lead.agentId)
      if (denied) return setToast(denied)
      run(applyNotConnected(data, leadId, user.id))
    },
    setFollowUp(leadId: string, date: string) {
      const lead = data.leads.find((item) => item.id === leadId)
      if (!lead || !user) return
      const denied = owns(lead.agentId)
      if (denied) return setToast(denied)
      run(applyFollowUp(data, leadId, date))
    },
    markLost(leadId: string, reason: string) {
      const lead = data.leads.find((item) => item.id === leadId)
      if (!lead || !user) return
      const denied = owns(lead.agentId)
      if (denied) return setToast(denied)
      run(applyLost(data, leadId, reason, user.id))
    },
    createQuote(input: { leadId?: string; customerId?: string; productId: string; premium: number; sumInsured: number }) {
      if (!user || !allows(user, 'quotes.manage')) return setToast('This account cannot draft quotations')
      const lead = input.leadId ? data.leads.find((item) => item.id === input.leadId) : undefined
      const customer = input.customerId ? data.customers.find((item) => item.id === input.customerId) : undefined
      const agentId = customer?.agentId ?? lead?.agentId
      if (!agentId) return setToast('Choose a lead or a customer')
      const denied = owns(agentId)
      if (denied) return setToast(denied)
      run(applyCreateQuote(data, input, user.id))
    },
    acceptQuote(quoteId: string) {
      const quote = data.quotations.find((item) => item.id === quoteId)
      if (!quote || quote.status !== 'Sent') return setToast('This quote is not waiting for a decision')
      run(applyQuoteStatus(data, quoteId, 'Accepted', 'customer'))
    },
    setQuoteStatus(quoteId: string, status: QuoteStatus) {
      const quote = data.quotations.find((item) => item.id === quoteId)
      if (!quote || !user || !allows(user, 'quotes.manage')) return setToast('This account cannot change quotations')
      const denied = owns(quote.agentId)
      if (denied) return setToast(denied)
      run(applyQuoteStatus(data, quoteId, status, user.id))
    },
    convertLead(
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
    ) {
      const lead = data.leads.find((item) => item.id === leadId)
      if (!lead || !user || !allows(user, 'leads.create')) return setToast('This account cannot convert leads')
      const denied = owns(lead.agentId)
      if (denied) return setToast(denied)
      run(applyConvert(data, leadId, input, user.id))
    },
    submitGovId(target: { type: 'lead' | 'customer'; id: string }, input: { kind: GovIdKind; fileName: string }) {
      run(applyGovId(data, target, input))
    },
    setKycDocs(customerId: string, docs: Data['customers'][number]['kycDocs'], pan: string) {
      const customer = data.customers.find((item) => item.id === customerId)
      if (!customer || !user || !allows(user, 'customers.edit')) return setToast('This account cannot edit KYC')
      const denied = owns(customer.agentId)
      if (denied) return setToast(denied)
      run(applyKycDocs(data, customerId, docs, pan))
    },
    verifyKyc(customerId: string) {
      const customer = data.customers.find((item) => item.id === customerId)
      if (!customer || !user || !allows(user, 'kyc.verify')) return setToast('KYC verification sits with policy operations')
      const denied = owns(customer.agentId)
      if (denied) return setToast(denied)
      run(applyVerifyKyc(data, customerId, user.id))
    },
    rejectKyc(customerId: string) {
      if (!user || !allows(user, 'kyc.verify')) return setToast('KYC rejection sits with policy operations')
      run(applyRejectKyc(data, customerId, user.id))
    },
    decideKyc(target: { type: 'lead' | 'customer'; id: string }, decision: 'Verified' | 'Rejected' | 'On hold', reason: string) {
      if (!user || (!allows(user, 'claims.review') && !allows(user, 'kyc.verify'))) {
        return setToast('KYC checks sit with the claims officer')
      }
      run(applyKycDecision(data, target, decision, reason, user.id))
    },
    addDependent(customerId: string, name: string, relation: string) {
      const customer = data.customers.find((item) => item.id === customerId)
      if (!customer || !user || !allows(user, 'customers.edit')) return
      const denied = owns(customer.agentId)
      if (denied) return setToast(denied)
      run(applyDependent(data, customerId, name, relation))
    },
    recordPayment(input: { quotationId?: string; policyId?: string; amount: number; mode: PayMode; receipt: string; asDue: boolean }) {
      if (!user || (!allows(user, 'payments.record') && !allows(user, 'payments.reconcile'))) {
        return setToast('This account cannot record premium')
      }
      const quote = input.quotationId ? data.quotations.find((item) => item.id === input.quotationId) : undefined
      const policy = input.policyId ? data.policies.find((item) => item.id === input.policyId) : undefined
      const agentId = quote?.agentId ?? policy?.agentId
      if (!agentId) return setToast('Choose a quotation or a policy')
      if (!allows(user, 'payments.reconcile')) {
        const denied = owns(agentId)
        if (denied) return setToast(denied)
      }
      run(applyPayment(data, input, user.id))
    },
    refundPayment(paymentId: string) {
      if (!user || !allows(user, 'payments.reconcile')) return setToast('Refunds sit with the admin')
      run(applyRefund(data, paymentId, user.id))
    },
    issuePolicy(quotationId: string, details?: { number: string; end: string }) {
      const quote = data.quotations.find((item) => item.id === quotationId)
      if (!quote || !user || !allows(user, 'policies.issue_record')) {
        return setToast('Recording an issued policy sits with the admin')
      }
      run(applyIssue(data, quotationId, user.id, details))
    },
    addEndorsement(policyId: string, note: string) {
      const policy = data.policies.find((item) => item.id === policyId)
      if (!policy || !user || !allows(user, 'policies.endorse')) return setToast('This account cannot endorse a policy')
      const denied = owns(policy.agentId)
      if (denied) return setToast(denied)
      run(applyEndorsement(data, policyId, note, user.id))
    },
    setNominee(policyId: string, nominee: { name: string; relation: string; share: number }) {
      const policy = data.policies.find((item) => item.id === policyId)
      if (!policy || !user || !allows(user, 'policies.endorse')) return setToast('This account cannot record a nominee')
      const denied = owns(policy.agentId)
      if (denied) return setToast(denied)
      run(applySetNominee(data, policyId, nominee, user.id))
    },
    cancelPolicy(policyId: string) {
      if (!user || !allows(user, 'policies.cancel')) return setToast('Cancellation sits with the organization admin')
      run(applyCancel(data, policyId, user.id))
    },
    registerClaim(input: { policyId: string; peril: string; amount: number; note: string; incident: string; covered: boolean }) {
      const policy = data.policies.find((item) => item.id === input.policyId)
      if (!policy || !user) return
      const allowed =
        allows(user, 'claims.review') ||
        allows(user, 'users.manage') ||
        (allows(user, 'claims.register') && allows(user, 'leads.view_own') && user.agentId === policy.agentId)
      if (!allowed) return setToast('This policy is outside your book')
      const handler = allows(user, 'claims.review')
        ? user.id
        : data.users.find((item) => item.roles.includes('Claims Officer'))?.id ?? user.id
      run(applyClaim(data, input, user.id, handler))
    },
    setClaimDocs(claimId: string, docs: DocFlag[]) {
      const claim = data.claims.find((item) => item.id === claimId)
      const policy = claim ? data.policies.find((item) => item.id === claim.policyId) : undefined
      if (!claim || !policy || !user) return
      const allowed = allows(user, 'claims.review') || (allows(user, 'claims.register') && user.agentId === policy.agentId)
      if (!allowed) return setToast('This claim is outside your book')
      run(applyClaimDocs(data, claimId, docs))
    },
    setClaimStatus(claimId: string, status: ClaimStatus, note: string, settlement?: number) {
      if (!user || !allows(user, 'claims.review')) return setToast('Claim decisions sit with the claims desk')
      run(applyClaimStatus(data, claimId, status, { note, settlement }, user.id))
    },
    addActivity(input: { entity: Activity['entity']; entityId: string; kind: ActivityKind; body: string }) {
      if (!user) return
      let agentId = user.agentId ?? data.agents[0]?.id ?? ''
      if (input.entity === 'lead') {
        const lead = data.leads.find((item) => item.id === input.entityId)
        if (!lead) return
        if (!allows(user, 'leads.create') && !allows(user, 'leads.view_team') && !allows(user, 'users.manage')) {
          return setToast('Lead notes sit with the sales desk')
        }
        const denied = owns(lead.agentId)
        if (denied) return setToast(denied)
        agentId = lead.agentId
      }
      if (input.entity === 'customer') {
        const customer = data.customers.find((item) => item.id === input.entityId)
        if (!customer) return
        if (!allows(user, 'customers.view')) return setToast('This customer is outside your desk')
        if (allows(user, 'leads.view_own') && !allows(user, 'users.manage') && !allows(user, 'tickets.manage') && !allows(user, 'claims.review')) {
          const denied = owns(customer.agentId)
          if (denied) return setToast(denied)
        }
        agentId = customer.agentId
      }
      if (input.entity === 'claim') {
        const claim = data.claims.find((item) => item.id === input.entityId)
        const policy = claim ? data.policies.find((item) => item.id === claim.policyId) : undefined
        if (!policy) return
        if (allows(user, 'leads.view_own') && !allows(user, 'claims.review') && user.agentId !== policy.agentId) {
          return setToast('This claim is outside your book')
        }
        agentId = policy.agentId
      }
      run(applyActivity(data, { ...input, agentId }))
    },
    completeReminder(reminderId: string) {
      const reminder = data.reminders.find((item) => item.id === reminderId)
      if (!reminder || !user) return
      if (!allows(user, 'renewals.log') && !allows(user, 'policies.renew')) return setToast('Renewal calls sit with sales or support')
      if (allows(user, 'leads.view_own') && !allows(user, 'tickets.manage') && user.agentId !== reminder.assigneeId) {
        return setToast('This renewal sits with another agent')
      }
      run(applyReminderDone(data, reminderId))
    },
    loseRenewal(policyId: string, reason: string) {
      const policy = data.policies.find((item) => item.id === policyId)
      if (!policy || !user || !allows(user, 'policies.renew')) return setToast('Marking a renewal lost sits with the agent')
      const denied = owns(policy.agentId)
      if (denied) return setToast(denied)
      run(applyLoseRenewal(data, policyId, reason, user.id))
    },
    renewPolicy(policyId: string, input: { premium: number; mode: PayMode; receipt: string }) {
      const policy = data.policies.find((item) => item.id === policyId)
      if (!policy || !user || !allows(user, 'policies.renew')) return setToast('Binding the next term sits with the agent or the organization admin')
      const denied = owns(policy.agentId)
      if (denied) return setToast(denied)
      run(applyRenew(data, policyId, input, user.id))
    },
    createAgent(input: { name: string; region: string; phone: string }) {
      if (!user || !allows(user, 'users.manage')) return setToast('Adding an agent sits with the organization admin')
      run(applyAgent(data, input, user.id))
    },
    createStaff(input: { name: string; role: Role; managerId?: string }) {
      if (!user || !allows(user, 'users.manage')) return setToast('Adding a person sits with the organization admin')
      run(applyStaff(data, input, user.id))
    },
    updateUser(userId: string, patch: { role?: Role; managerId?: string }) {
      if (!user || !allows(user, 'users.manage')) return setToast('Access changes sit with the organization admin')
      run(applyUpdateUser(data, userId, patch, user.id))
    },
    setSourceRule(source: Source, patch: { enabled?: boolean; rule?: AssignmentRule }) {
      if (!user || !allows(user, 'users.manage')) return setToast('Lead source rules sit with the organization admin')
      run(applySourceRule(data, source, patch, user.id))
    },
    setCommission(commissionId: string, status: CommissionStatus) {
      if (!user || !allows(user, 'commissions.manage')) return setToast('Commission payouts sit with the admin')
      run(applyCommission(data, commissionId, status, user.id))
    },
    submitProposal(quotationId: string) {
      const quote = data.quotations.find((item) => item.id === quotationId)
      if (!quote || !user || !allows(user, 'proposals.submit')) return setToast('Submitting a proposal sits with the agent')
      const denied = owns(quote.agentId)
      if (denied) return setToast(denied)
      run(applySubmitProposal(data, quotationId, user.id))
    },
    setProposalStatus(proposalId: string, status: ProposalStatus, note: string) {
      if (!user) return
      const proposal = data.proposals.find((item) => item.id === proposalId)
      const quote = proposal ? data.quotations.find((item) => item.id === proposal.quotationId) : undefined
      const agentResubmits =
        proposal?.status === 'More information' &&
        status === 'Document check' &&
        allows(user, 'proposals.submit') &&
        quote &&
        !owns(quote.agentId)
      if (!agentResubmits && !allows(user, 'proposals.manage')) return setToast('Proposal checks sit with the admin')
      run(applyProposalStatus(data, proposalId, status, note, user.id))
    },
    createTicket(input: { customerId: string; kind: TicketKind; subject: string; department: Department }) {
      if (!user || !allows(user, 'tickets.manage')) return setToast('Service tickets sit with customer support')
      run(applyTicket(data, input, user.id))
    },
    setTicketStatus(ticketId: string, status: TicketStatus, note: string) {
      if (!user || !allows(user, 'tickets.manage')) return setToast('Service tickets sit with customer support')
      run(applyTicketStatus(data, ticketId, status, note, user.id))
    },
    restore() {
      setData(normalize(seedData()))
      setView('desk')
      setFocus(null)
      setModal(null)
      setQuery('')
      setToast('Sample book restored')
    },
  }

  return <CrmContext.Provider value={api}>{children}</CrmContext.Provider>
}

export function useCrm() {
  const ctx = useContext(CrmContext)
  if (!ctx) throw new Error('useCrm must be used inside CrmProvider')
  return ctx
}

type Crm = {
  data: Data
  book: Data
  user: User
  view: View
  preset: string | null
  query: string
  focus: Focus | null
  modal: Modal | null
  toast: string | null
  setView: (view: View) => void
  openList: (view: View, preset: string) => void
  setQuery: (query: string) => void
  setUser: (id: string) => void
  openFocus: (focus: Focus) => void
  closeFocus: () => void
  openModal: (modal: Modal) => void
  closeModal: () => void
  dismissToast: () => void
  createLead: (input: LeadInput) => void
  importLeads: (text: string, agentId: string) => void
  assignLead: (leadId: string, agentId: string) => void
  distributeLeads: () => void
  assignLeads: (leadIds: string[], agentId: string) => void
  markContacted: (leadId: string) => void
  markInterested: (leadId: string) => void
  markNotConnected: (leadId: string) => void
  setFollowUp: (leadId: string, date: string) => void
  markLost: (leadId: string, reason: string) => void
  createQuote: (input: { leadId?: string; customerId?: string; productId: string; premium: number; sumInsured: number }) => void
  acceptQuote: (quoteId: string) => void
  setQuoteStatus: (quoteId: string, status: QuoteStatus) => void
  convertLead: (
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
  ) => void
  submitGovId: (target: { type: 'lead' | 'customer'; id: string }, input: { kind: GovIdKind; fileName: string }) => void
  setKycDocs: (customerId: string, docs: Data['customers'][number]['kycDocs'], pan: string) => void
  verifyKyc: (customerId: string) => void
  rejectKyc: (customerId: string) => void
  decideKyc: (
    target: { type: 'lead' | 'customer'; id: string },
    decision: 'Verified' | 'Rejected' | 'On hold',
    reason: string,
  ) => void
  addDependent: (customerId: string, name: string, relation: string) => void
  recordPayment: (input: {
    quotationId?: string
    policyId?: string
    amount: number
    mode: PayMode
    receipt: string
    asDue: boolean
  }) => void
  refundPayment: (paymentId: string) => void
  issuePolicy: (quotationId: string, details?: { number: string; end: string }) => void
  addEndorsement: (policyId: string, note: string) => void
  setNominee: (policyId: string, nominee: { name: string; relation: string; share: number }) => void
  cancelPolicy: (policyId: string) => void
  registerClaim: (input: { policyId: string; peril: string; amount: number; note: string; incident: string; covered: boolean }) => void
  setClaimDocs: (claimId: string, docs: DocFlag[]) => void
  setClaimStatus: (claimId: string, status: ClaimStatus, note: string, settlement?: number) => void
  addActivity: (input: { entity: Activity['entity']; entityId: string; kind: ActivityKind; body: string }) => void
  completeReminder: (reminderId: string) => void
  loseRenewal: (policyId: string, reason: string) => void
  renewPolicy: (policyId: string, input: { premium: number; mode: PayMode; receipt: string }) => void
  createAgent: (input: { name: string; region: string; phone: string }) => void
  createStaff: (input: { name: string; role: Role; managerId?: string }) => void
  updateUser: (userId: string, patch: { role?: Role; managerId?: string }) => void
  setSourceRule: (source: Source, patch: { enabled?: boolean; rule?: AssignmentRule }) => void
  setCommission: (commissionId: string, status: CommissionStatus) => void
  submitProposal: (quotationId: string) => void
  setProposalStatus: (proposalId: string, status: ProposalStatus, note: string) => void
  createTicket: (input: { customerId: string; kind: TicketKind; subject: string; department: Department }) => void
  setTicketStatus: (ticketId: string, status: TicketStatus, note: string) => void
  restore: () => void
}
