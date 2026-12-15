import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { allows } from '../access.ts'
import { daysUntil, formatDate, formatWhen, inr, matches, pct } from '../format.ts'
import { names } from '../names.ts'
import { sourceRulesFor } from '../rules.ts'
import { useCrm } from '../store.tsx'
import { ASSIGNMENT_RULES, LINES, PAYMENT_STATUSES, PAY_MODES, POLICY_STATUSES, PROPOSAL_STATUSES, ROLES, SOURCES } from '../types.ts'
import type { AssignmentRule, Line, PayMode, PaymentStatus, PolicyStatus, Proposal, ProposalStatus, Role, Source } from '../types.ts'
import { Badge, Field, LinePill, PROGRESS_LABEL } from '../ui.tsx'
import type { ProgressTone } from '../ui.tsx'

export function AllRecords() {
  const crm = useCrm()
  const who = names(crm.data)
  const q = crm.query
  const leadsOnly = crm.preset === 'leads:all'
  const leads = crm.book.leads.filter((lead) => matches(q, [lead.name, lead.phone, lead.city, lead.line, lead.status, lead.source]))
  const customers = crm.book.customers.filter((customer) =>
    matches(q, [customer.name, customer.phone, customer.city, customer.email]),
  )
  const policies = crm.book.policies.filter((policy) =>
    matches(q, [policy.number, who.customer(policy.customerId), policy.line, policy.status, policy.cover]),
  )
  const claims = crm.book.claims.filter((claim) =>
    matches(q, [claim.number, claim.peril, claim.status, who.customer(claim.customerId)]),
  )

  return (
    <div className="stack">
      <p className="quiet">Use the search box to narrow leads, customers, policies, and claims together.</p>
      <RecordList title="Leads" count={leads.length}>
        {leads.map((lead) => (
          <li key={lead.id}>
            <button type="button" className="link-row" onClick={() => crm.openFocus({ type: 'lead', id: lead.id })}>
              <span>
                <strong>{lead.name}</strong>
                <small>
                  {lead.city} · {lead.source} · {who.agent(lead.agentId)}
                </small>
              </span>
              <Badge value={lead.status} />
            </button>
          </li>
        ))}
      </RecordList>
      {leadsOnly ? null : (
      <>
      <RecordList title="Customers" count={customers.length}>
        {customers.map((customer) => (
          <li key={customer.id}>
            <button type="button" className="link-row" onClick={() => crm.openFocus({ type: 'customer', id: customer.id })}>
              <span>
                <strong>{customer.name}</strong>
                <small>
                  {customer.city} · {customer.phone}
                </small>
              </span>
            </button>
          </li>
        ))}
      </RecordList>
      <RecordList title="Policies" count={policies.length}>
        {policies.map((policy) => (
          <li key={policy.id}>
            <button type="button" className="link-row" onClick={() => crm.openFocus({ type: 'policy', id: policy.id })}>
              <span>
                <strong>{policy.number}</strong>
                <small>{who.customer(policy.customerId)}</small>
              </span>
              <LinePill line={policy.line} />
            </button>
          </li>
        ))}
      </RecordList>
      <RecordList title="Claims" count={claims.length}>
        {claims.map((claim) => (
          <li key={claim.id}>
            <button type="button" className="link-row" onClick={() => crm.openFocus({ type: 'claim', id: claim.id })}>
              <span>
                <strong>{claim.number}</strong>
                <small>
                  {who.customer(claim.customerId)} · {claim.peril}
                </small>
              </span>
              <Badge value={claim.status} />
            </button>
          </li>
        ))}
      </RecordList>
      </>
      )}
    </div>
  )
}

function RecordList({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="panel">
      <header className="panel-head">
        <h2>
          {title} <span className="quiet">{count}</span>
        </h2>
      </header>
      {count === 0 ? <p className="quiet">Nothing matches this search.</p> : <ul className="plain">{children}</ul>}
    </section>
  )
}

function personStatus(active: boolean) {
  return active ? 'Active' : 'Inactive'
}

function lastActiveAt(personId: string, agentId: string | undefined, activities: { at: string; agentId: string }[], audits: { at: string; actorId: string }[]) {
  const times = [
    ...activities.filter((item) => agentId && item.agentId === agentId).map((item) => item.at),
    ...audits.filter((item) => item.actorId === personId).map((item) => item.at),
  ].sort()
  return times.at(-1) ?? ''
}

export function Employees() {
  const crm = useCrm()
  const who = names(crm.data)
  const managers = crm.data.users.filter((user) => user.roles.includes('Sales Manager'))
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('Agent')
  const [region, setRegion] = useState('')
  const [phone, setPhone] = useState('')
  const [managerId, setManagerId] = useState(managers[0]?.id ?? '')
  const [roleFilter, setRoleFilter] = useState<'All' | Role>('All')
  const [managerFilter, setManagerFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')

  function add(event: FormEvent) {
    event.preventDefault()
    if (role === 'Agent') crm.createAgent({ name, region, phone })
    else crm.createStaff({ name, role, managerId: managerId || undefined })
    setName('')
    setPhone('')
  }

  const rows = crm.data.users
    .map((person) => {
      const agent = person.agentId ? crm.data.agents.find((item) => item.id === person.agentId) : undefined
      const active = agent ? agent.active : true
      const teamIds = person.roles.includes('Sales Manager')
        ? crm.data.users.filter((user) => user.managerId === person.id).map((user) => user.agentId).filter((id): id is string => Boolean(id))
        : []
      const openLeads = crm.data.leads.filter((lead) => lead.status !== 'Converted' && lead.status !== 'Lost')
      const activeLeads = person.agentId
        ? openLeads.filter((lead) => lead.agentId === person.agentId).length
        : teamIds.length
          ? openLeads.filter((lead) => teamIds.includes(lead.agentId)).length
          : 0
      return { person, active, activeLeads, seen: lastActiveAt(person.id, person.agentId, crm.data.activities, crm.data.audits) }
    })
    .filter((row) => roleFilter === 'All' || row.person.roles[0] === roleFilter)
    .filter((row) => managerFilter === 'All' || (managerFilter === 'none' ? !row.person.managerId : row.person.managerId === managerFilter))
    .filter((row) => statusFilter === 'All' || personStatus(row.active) === statusFilter)
    .filter((row) => matches(crm.query, [row.person.name, row.person.roles[0], who.user(row.person.managerId ?? '')]))

  return (
    <div className="stack">
      <form className="panel pad stack" onSubmit={add}>
        <h2>Add a person</h2>
        <div className="grid-2">
          <Field label="Name">
            <input value={name} onChange={(event) => setName(event.target.value)} required />
          </Field>
          <Field label="Role">
            <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
              {ROLES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </Field>
          {role === 'Agent' ? (
            <>
              <Field label="Region">
                <input value={region} onChange={(event) => setRegion(event.target.value)} required />
              </Field>
              <Field label="Mobile">
                <input value={phone} onChange={(event) => setPhone(event.target.value)} required />
              </Field>
            </>
          ) : (
            <Field label="Manager">
              <select value={managerId} onChange={(event) => setManagerId(event.target.value)}>
                <option value="">No manager</option>
                {managers.map((manager) => (
                  <option key={manager.id} value={manager.id}>
                    {manager.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <button type="submit" className="btn primary">
          Add
        </button>
      </form>
      <div className="filters">
        <label className="filter-line">
          <span>Role</span>
          <select className="filter-select" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value as 'All' | Role)}>
            <option value="All">All roles</option>
            {ROLES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Manager</span>
          <select className="filter-select" value={managerFilter} onChange={(event) => setManagerFilter(event.target.value)}>
            <option value="All">All managers</option>
            <option value="none">No manager</option>
            {managers.map((manager) => (
              <option key={manager.id} value={manager.id}>
                {manager.name}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Status</span>
          <select className="filter-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option>All</option>
            <option>Active</option>
            <option>Inactive</option>
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="quiet panel pad">No one matches this filter.</p>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Manager</th>
                <th>Active leads</th>
                <th>Last active</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.person.id}>
                  <td>
                    <strong>{row.person.name}</strong>
                  </td>
                  <td>
                    <select
                      className="field"
                      aria-label={`Role for ${row.person.name}`}
                      value={row.person.roles[0]}
                      onChange={(event) => crm.updateUser(row.person.id, { role: event.target.value as Role })}
                    >
                      {ROLES.map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      className="field"
                      aria-label={`Manager for ${row.person.name}`}
                      value={row.person.managerId ?? ''}
                      onChange={(event) => crm.updateUser(row.person.id, { managerId: event.target.value })}
                    >
                      <option value="">No manager</option>
                      {managers.map((manager) => (
                        <option key={manager.id} value={manager.id}>
                          {manager.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>{row.activeLeads}</td>
                  <td>{row.seen ? formatWhen(row.seen) : 'No activity'}</td>
                  <td>
                    <Badge value={personStatus(row.active)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function LeadRules() {
  const crm = useCrm()
  const [source, setSource] = useState<'All' | Source>('All')
  const [status, setStatus] = useState('All')
  const unassigned = crm.book.leads.filter((lead) => !lead.agentId && lead.status !== 'Converted' && lead.status !== 'Lost').length
  const rows = sourceRulesFor(crm.data)
    .map((rule) => {
      const leads = crm.book.leads.filter((lead) => lead.source === rule.source)
      const converted = leads.filter((lead) => lead.status === 'Converted').length
      return { ...rule, leads: leads.length, rate: leads.length ? converted / leads.length : 0 }
    })
    .filter((row) => source === 'All' || row.source === source)
    .filter((row) => status === 'All' || (status === 'On' ? row.enabled : !row.enabled))

  return (
    <div className="stack">
      <section className="panel pad">
        <h2>Assignment</h2>
        <p>Round robin spreads unassigned leads from sources that are on. A source set to manual stays with the sales manager.</p>
        <p className="quiet">{unassigned} unassigned now.</p>
        <button type="button" className="btn" onClick={() => crm.distributeLeads()}>
          Round robin
        </button>
      </section>
      <div className="filters">
        <label className="filter-line">
          <span>Source</span>
          <select className="filter-select" value={source} onChange={(event) => setSource(event.target.value as 'All' | Source)}>
            <option value="All">All sources</option>
            {SOURCES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Status</span>
          <select className="filter-select" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option>All</option>
            <option>On</option>
            <option>Off</option>
          </select>
        </label>
      </div>
      <div className="table-wrap panel">
        <table>
          <thead>
            <tr>
              <th>Source</th>
              <th>Leads</th>
              <th>Conversion %</th>
              <th>Assignment rule</th>
              <th>On/off</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.source}>
                <td>{row.source}</td>
                <td>{row.leads}</td>
                <td>{row.leads ? pct(row.rate) : '—'}</td>
                <td>
                  <select
                    className="field"
                    aria-label={`Assignment rule for ${row.source}`}
                    value={row.rule}
                    onChange={(event) => crm.setSourceRule(row.source, { rule: event.target.value as AssignmentRule })}
                  >
                    {ASSIGNMENT_RULES.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <button
                    type="button"
                    className={row.enabled ? 'btn tiny' : 'btn ghost tiny'}
                    aria-pressed={row.enabled}
                    onClick={() => crm.setSourceRule(row.source, { enabled: !row.enabled })}
                  >
                    {row.enabled ? 'On' : 'Off'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function PaymentsCommissions() {
  const crm = useCrm()
  const who = names(crm.data)
  const [status, setStatus] = useState<'All' | PaymentStatus>(crm.preset === 'payments:paid' ? 'Paid' : 'All')
  const [insurer, setInsurer] = useState('All')
  const [mode, setMode] = useState<'All' | PayMode>('All')
  const rows = crm.book.payments
    .map((payment) => {
      const policy = payment.policyId ? crm.data.policies.find((item) => item.id === payment.policyId) : undefined
      const commission = policy ? crm.book.commissions.find((item) => item.policyId === policy.id) : undefined
      return { payment, policy, commission }
    })
    .filter((row) => status === 'All' || row.payment.status === status)
    .filter((row) => insurer === 'All' || row.policy?.insurerId === insurer)
    .filter((row) => mode === 'All' || row.payment.mode === mode)
    .filter((row) =>
      matches(crm.query, [who.customer(row.payment.customerId), row.policy?.number, row.payment.status, row.payment.mode, row.payment.receipt]),
    )

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>Payment status</span>
          <select className="filter-select" value={status} onChange={(event) => setStatus(event.target.value as 'All' | PaymentStatus)}>
            <option value="All">All statuses</option>
            {PAYMENT_STATUSES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Insurer</span>
          <select className="filter-select" value={insurer} onChange={(event) => setInsurer(event.target.value)}>
            <option value="All">All insurers</option>
            {crm.data.insurers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Mode</span>
          <select className="filter-select" value={mode} onChange={(event) => setMode(event.target.value as 'All' | PayMode)}>
            <option value="All">All modes</option>
            {PAY_MODES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="quiet panel pad">No payments in this filter.</p>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Policy no.</th>
                <th className="money">Premium</th>
                <th>Paid on</th>
                <th>Mode</th>
                <th className="money">Commission due</th>
                <th className="money">Commission received</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const due = row.commission && row.commission.status !== 'Paid' ? row.commission.amount : 0
                const received = row.commission?.status === 'Paid' ? row.commission.amount : 0
                return (
                  <tr key={row.payment.id}>
                    <td>{who.customer(row.payment.customerId)}</td>
                    <td>{row.policy?.number ?? '—'}</td>
                    <td className="money">{inr(row.payment.amount)}</td>
                    <td>{row.payment.paidOn ? formatDate(row.payment.paidOn) : '—'}</td>
                    <td>{row.payment.mode ?? '—'}</td>
                    <td className="money">{row.commission ? inr(due) : '—'}</td>
                    <td className="money">{row.commission ? inr(received) : '—'}</td>
                    <td className="actions-cell">
                      {row.commission?.status === 'Accrued' ? (
                        <button type="button" className="btn tiny" onClick={() => crm.setCommission(row.commission!.id, 'Payable')}>
                          Approve
                        </button>
                      ) : null}
                      {row.commission?.status === 'Payable' ? (
                        <button type="button" className="btn primary tiny" onClick={() => crm.setCommission(row.commission!.id, 'Paid')}>
                          Mark paid
                        </button>
                      ) : null}
                      {allows(crm.user, 'payments.reconcile') && row.payment.status === 'Paid' ? (
                        <button type="button" className="btn ghost tiny" onClick={() => crm.refundPayment(row.payment.id)}>
                          Refund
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
    </div>
  )
}

function proposalDocs(proposal: Proposal, data: ReturnType<typeof useCrm>['data']) {
  const customer = proposal.customerId ? data.customers.find((item) => item.id === proposal.customerId) : undefined
  if (customer) {
    const flags = [customer.kycDocs.pan, customer.kycDocs.address, customer.kycDocs.photo, customer.consent.accepted]
    return { got: flags.filter(Boolean).length, total: flags.length }
  }
  return { got: data.leads.find((lead) => lead.id === proposal.leadId)?.govId ? 1 : 0, total: 4 }
}

function ProposalActions({ proposal }: { proposal: Proposal }) {
  const crm = useCrm()
  const quote = crm.data.quotations.find((item) => item.id === proposal.quotationId)
  const [number, setNumber] = useState('')
  const [end, setEnd] = useState('')
  return (
    <span className="actions-cell">
      {proposal.status !== 'Approved' && proposal.status !== 'More information' && proposal.status !== 'Rejected' && proposal.status !== 'Policy issued' ? (
        <>
          <button
            type="button"
            className="btn ghost tiny"
            onClick={(event) => {
              event.stopPropagation()
              crm.setProposalStatus(proposal.id, 'More information', 'Sent back to the agent. Something is missing.')
            }}
          >
            Send back
          </button>
          <button
            type="button"
            className="btn danger tiny"
            onClick={(event) => {
              event.stopPropagation()
              crm.setProposalStatus(proposal.id, 'Rejected', 'The insurer rejected this proposal.')
            }}
          >
            Insurer rejected
          </button>
        </>
      ) : null}
      {proposal.status === 'Approved' && quote ? (
        <>
          <button
            type="button"
            className="btn ghost tiny"
            onClick={(event) => {
              event.stopPropagation()
              crm.openModal({ type: 'payment', quotationId: quote.id })
            }}
          >
            Record premium
          </button>
          <input
            aria-label="Policy number"
            placeholder="Policy number"
            value={number}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => setNumber(event.target.value)}
          />
          <input
            aria-label="Expiry"
            type="date"
            value={end}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => setEnd(event.target.value)}
          />
          <button
            type="button"
            className="btn tiny"
            onClick={(event) => {
              event.stopPropagation()
              crm.issuePolicy(quote.id, { number, end })
            }}
          >
            Record policy
          </button>
        </>
      ) : null}
    </span>
  )
}

export function AdminProposals() {
  const crm = useCrm()
  const who = names(crm.data)
  const [stage, setStage] = useState<'All' | 'check' | ProposalStatus>(crm.preset === 'proposals:check' ? 'check' : 'All')
  const [insurer, setInsurer] = useState('All')
  const [agent, setAgent] = useState('All')
  const rows = crm.book.proposals
    .map((proposal) => {
      const quote = crm.data.quotations.find((item) => item.id === proposal.quotationId)
      const person =
        (proposal.customerId ? who.customer(proposal.customerId) : '') ||
        crm.data.leads.find((lead) => lead.id === proposal.leadId)?.name ||
        'Prospect'
      return { proposal, quote, person, age: Math.max(0, -daysUntil(proposal.updated)), docs: proposalDocs(proposal, crm.data) }
    })
    .filter((row) =>
      stage === 'All' ? true : stage === 'check' ? row.proposal.status !== 'Policy issued' && row.proposal.status !== 'Rejected' : row.proposal.status === stage,
    )
    .filter((row) => insurer === 'All' || row.quote?.insurerId === insurer)
    .filter((row) => agent === 'All' || row.quote?.agentId === agent)
    .filter((row) => matches(crm.query, [row.person, row.proposal.status, row.quote?.line, who.product(row.quote?.productId ?? ''), who.agent(row.quote?.agentId ?? '')]))
    .sort((a, b) => b.age - a.age)

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>Stage</span>
          <select className="filter-select" value={stage} onChange={(event) => setStage(event.target.value as 'All' | 'check' | ProposalStatus)}>
            <option value="All">All stages</option>
            <option value="check">To check</option>
            {PROPOSAL_STATUSES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Insurer</span>
          <select className="filter-select" value={insurer} onChange={(event) => setInsurer(event.target.value)}>
            <option value="All">All insurers</option>
            {crm.data.insurers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Agent</span>
          <select className="filter-select" value={agent} onChange={(event) => setAgent(event.target.value)}>
            <option value="All">All agents</option>
            {crm.data.agents.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="quiet panel pad">No proposals in this filter.</p>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Agent</th>
                <th>Insurer</th>
                <th>Plan</th>
                <th className="money">Premium</th>
                <th>Documents</th>
                <th>Stage</th>
                <th>Age</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const docTone: ProgressTone = row.docs.total === 0 ? 'none' : row.docs.got >= row.docs.total ? 'done' : 'progress'
                return (
                <tr key={row.proposal.id}>
                  <td>{row.person}</td>
                  <td>{who.agent(row.quote?.agentId ?? '')}</td>
                  <td>{row.quote ? who.insurer(row.quote.insurerId) : '—'}</td>
                  <td>{row.quote ? who.product(row.quote.productId) : '—'}</td>
                  <td className="money">{row.quote ? inr(row.quote.premium) : '—'}</td>
                  <td>
                    <span className="track" aria-label={`${row.docs.got} of ${row.docs.total} documents, ${PROGRESS_LABEL[docTone]}`}>
                      <span className={`fill ${docTone}`} style={{ width: `${row.docs.total > 0 ? Math.round((row.docs.got / row.docs.total) * 100) : 0}%` }} />
                    </span>
                    <small>
                      {row.docs.got} of {row.docs.total} · {PROGRESS_LABEL[docTone]}
                    </small>
                  </td>
                  <td>
                    <Badge value={row.proposal.status} />
                  </td>
                  <td>{row.age === 0 ? 'Today' : row.age === 1 ? '1 day' : `${row.age} days`}</td>
                  <td>
                    <ProposalActions proposal={row.proposal} />
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function AdminPolicies() {
  const crm = useCrm()
  const who = names(crm.data)
  const [status, setStatus] = useState<'All' | PolicyStatus>(crm.preset === 'policies:active' ? 'Active' : 'All')
  const [insurer, setInsurer] = useState('All')
  const [product, setProduct] = useState<'All' | Line>('All')
  const [expiry, setExpiry] = useState('All')
  const rows = crm.book.policies
    .map((policy) => ({ policy, days: daysUntil(policy.end) }))
    .filter((row) => status === 'All' || row.policy.status === status)
    .filter((row) => insurer === 'All' || row.policy.insurerId === insurer)
    .filter((row) => product === 'All' || row.policy.line === product)
    .filter((row) => {
      if (expiry === '30') return row.policy.status === 'Active' && row.days >= 0 && row.days <= 30
      if (expiry === '60') return row.policy.status === 'Active' && row.days >= 0 && row.days <= 60
      if (expiry === '90') return row.policy.status === 'Active' && row.days >= 0 && row.days <= 90
      if (expiry === 'past') return row.days < 0 || row.policy.status === 'Expired'
      return true
    })
    .filter((row) =>
      matches(crm.query, [row.policy.number, who.customer(row.policy.customerId), who.insurer(row.policy.insurerId), row.policy.line, row.policy.status]),
    )
    .sort((a, b) => a.policy.end.localeCompare(b.policy.end))

  return (
    <div className="stack">
      <div className="filters">
        <label className="filter-line">
          <span>Status</span>
          <select className="filter-select" value={status} onChange={(event) => setStatus(event.target.value as 'All' | PolicyStatus)}>
            <option value="All">All statuses</option>
            {POLICY_STATUSES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Insurer</span>
          <select className="filter-select" value={insurer} onChange={(event) => setInsurer(event.target.value)}>
            <option value="All">All insurers</option>
            {crm.data.insurers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Product</span>
          <select className="filter-select" value={product} onChange={(event) => setProduct(event.target.value as 'All' | Line)}>
            <option value="All">All products</option>
            {LINES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="filter-line">
          <span>Expiry</span>
          <select className="filter-select" value={expiry} onChange={(event) => setExpiry(event.target.value)}>
            <option value="All">Any expiry</option>
            <option value="30">Within 30 days</option>
            <option value="60">Within 60 days</option>
            <option value="90">Within 90 days</option>
            <option value="past">Already expired</option>
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="quiet panel pad">No policies in this filter.</p>
      ) : (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Policy no.</th>
                <th>Customer</th>
                <th>Insurer</th>
                <th>Product</th>
                <th>Start</th>
                <th>Expiry</th>
                <th className="money">Premium</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.policy.id} onClick={() => crm.openFocus({ type: 'policy', id: row.policy.id })}>
                  <td>{row.policy.number}</td>
                  <td>{who.customer(row.policy.customerId)}</td>
                  <td>{who.insurer(row.policy.insurerId)}</td>
                  <td>
                    <LinePill line={row.policy.line} />
                  </td>
                  <td>{formatDate(row.policy.start)}</td>
                  <td>{formatDate(row.policy.end)}</td>
                  <td className="money">{inr(row.policy.premium)}</td>
                  <td>
                    <Badge value={row.policy.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function Settings() {
  const crm = useCrm()
  return (
    <div className="stack">
      <section className="panel pad">
        <h2>Reminder timing</h2>
        <p>Renewal calls are raised at 30 days, 15 days, and 7 days before a policy expires. A reminder is not sent until someone opens the customer’s WhatsApp chat.</p>
      </section>
      <div className="split">
        <section className="panel">
          <header className="panel-head">
            <h2>Insurers</h2>
          </header>
          <ul className="plain">
            {crm.data.insurers.map((insurer) => (
              <li key={insurer.id}>
                <strong>{insurer.name}</strong>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <header className="panel-head">
            <h2>Products</h2>
          </header>
          <ul className="plain">
            {crm.data.products.map((product) => (
              <li key={product.id}>
                <span>
                  <strong>{product.name}</strong>
                  <small>{crm.data.insurers.find((item) => item.id === product.insurerId)?.name}</small>
                </span>
                <LinePill line={product.line} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
